"""Local Balor adapter. A fresh connection is made for each operator-selected job."""
import json
import os
import struct
import sys
from tempfile import TemporaryDirectory
from pathlib import Path


def read_profile():
    return json.loads(Path(os.environ["INNO_MACHINE_PROFILE"]).read_text())


def get_correction(profile):
    value = profile.get("correction_file")
    return Path(value) if value else None


def require_commissioned(profile):
    correction = get_correction(profile)
    if profile.get("verified_for_emission") is not True or not correction or not correction.is_file():
        raise RuntimeError("Ожидает приёмки станка и подтверждённой таблицы коррекции на Linux")
    if profile["field_mm"] != 175:
        raise RuntimeError("Профиль должен соответствовать полю 175 × 175 мм")


def transform(device, x, y, width, height, field):
    # OpenLaser output is X-right, Y-up. MeerK40t scene coordinates use Y-down.
    from meerk40t.core.units import UNITS_PER_MM
    mm_x = x + (field - width) / 2
    mm_y = height - y + (field - height) / 2
    native = device.view.position(mm_x * UNITS_PER_MM, mm_y * UNITS_PER_MM)
    result = tuple(round(v) for v in native)
    if any(not 0 <= v <= 65535 for v in result):
        raise ValueError("Точка выходит за пределы поля контроллера")
    return result


def run(manifest, profile, mock=False):
    with TemporaryDirectory(prefix="innoengrave-balor-") as settings:
        return run_balor(manifest, profile, mock, settings)


def run_balor(manifest, profile, mock, settings):
    if not mock:
        require_commissioned(profile)
    from meerk40t import main, internal_plugins
    from meerk40t.balormk.driver import BalorDriver
    from meerk40t.balormk.mock_connection import MockConnection
    from meerk40t.kernel import Kernel

    kernel = Kernel(settings, main.APPLICATION_VERSION, "innoengrave",
                    ansi=False, ignore_settings=True)
    kernel.args = main.parser.parse_args(["-z", "-Z", "-p", "-X", "-A"])
    kernel.add_plugin(internal_plugins.plugin)
    kernel(partial=True)
    controller = None
    try:
        kernel.root("device add balor-fiber\n")
        device = kernel.device
        if not device.path.startswith("balor"):
            raise RuntimeError("MeerK40t did not load Balor")
        device.mock = mock
        field = profile["field_mm"]
        device.lens_size = f"{field}mm"
        for setting in ("flip_x", "flip_y", "swap_xy", "delay_jump_short", "delay_jump_long",
                        "delay_laser_on", "delay_laser_off", "delay_polygon", "delay_end", "delay_openmo",
                        "first_pulse_killer", "pwm_pulse_width", "pwm_half_period", "standby_param_1",
                        "standby_param_2", "timing_mode", "delay_mode", "laser_mode", "control_mode",
                        "default_rapid_speed"):
            setattr(device, setting, profile[setting])
        if not mock:
            device.corfile = str(get_correction(profile))
            device.corfile_enabled = True
        device.realize()
        driver = BalorDriver(device, force_mock=mock)
        controller = driver.connection
        controller.connect_if_needed()
        if not controller.connection:
            raise RuntimeError("Balor did not connect")
        if mock:
            if not isinstance(controller.connection, MockConnection):
                raise RuntimeError("Expected MockConnection")
            connection = controller.connection
            def write(index, packet):
                if not connection.is_open(index) or len(packet) not in {12, 3072}:
                    raise ConnectionError("Invalid mock packet")
                connection.set_implied_response(struct.pack("<4H", 0, 0, 0, 0x20))
            connection.write = write

        width, height = manifest["width"], manifest["height"]
        controller.program_mode()
        for operation in manifest["operations"]:
            for stroke in operation["runs"]:
                points = stroke["points"]
                controller.set_settings({"speed": operation["speed"], "frequency": operation["frequency"],
                                         "power": stroke["power"] * 10})
                controller.goto(*transform(device, *points[:2], width, height, field))
                for i in range(2, len(points), 2):
                    controller.mark(*transform(device, *points[i:i + 2], width, height, field))
        print("transferred", flush=True)
        controller.rapid_mode()
        controller.wait_finished()
        if not controller.is_ready_and_not_busy():
            raise RuntimeError("Controller did not report completion")
        print("finished", flush=True)
    except Exception:
        if controller and controller.connection:
            controller.abort()
        raise
    finally:
        if controller:
            controller.disconnect()
        kernel()


if __name__ == "__main__":
    run(json.loads(Path(sys.argv[1]).read_text()), read_profile(), "--mock" in sys.argv[2:])
