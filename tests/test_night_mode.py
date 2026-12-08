#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Testy jednostkowe trybu nocnego i awaryjnego (ZOLTE_MIGAJACE / WYLACZONE) w kompilatorze.
"""

import unittest
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from compiler import compile_source_string


NIGHT_MODE_TRAFFIC_CODE = """
skrzyzowanie "Rondo_Tryb_Nocny" {
    kierunki {
        Wlot_Zachod: pojazdy;
        Wlot_Wschod: pojazdy;
        Wlot_Poludnie: pojazdy;
        Wlot_Polnoc: pojazdy;
        Tramwaj_Linia_WE: tramwaje;
        Tramwaj_Linia_NS: tramwaje;
        Piesi_Przejscia: piesi;
        Rowery_Przejazdy: rowery;
    }

    kolizje {
        Wlot_Zachod <-> Wlot_Poludnie;
        Wlot_Zachod <-> Wlot_Polnoc;
        Wlot_Wschod <-> Wlot_Poludnie;
        Wlot_Wschod <-> Wlot_Polnoc;
        Tramwaj_Linia_WE <-> Tramwaj_Linia_NS;
        Piesi_Przejscia <-> Wlot_Zachod;
    }

    cykl {
        krok(czas: 30s) {
            Wlot_Zachod: ZOLTE_MIGAJACE;
            Wlot_Wschod: ZOLTE_MIGAJACE;
            Wlot_Poludnie: ZOLTE_MIGAJACE;
            Wlot_Polnoc: ZOLTE_MIGAJACE;
            Tramwaj_Linia_WE: WYLACZONE;
            Tramwaj_Linia_NS: WYLACZONE;
            Piesi_Przejscia: WYLACZONE;
            Rowery_Przejazdy: ZOLTE_MIGAJACE;
        }
        krok(czas: 30s) {
            Wlot_Zachod: ZOLTE_MIGAJACE;
            Wlot_Wschod: ZOLTE_MIGAJACE;
            Wlot_Poludnie: ZOLTE_MIGAJACE;
            Wlot_Polnoc: ZOLTE_MIGAJACE;
            Tramwaj_Linia_WE: WYLACZONE;
            Tramwaj_Linia_NS: WYLACZONE;
            Piesi_Przejscia: WYLACZONE;
            Rowery_Przejazdy: ZOLTE_MIGAJACE;
        }
    }
}
"""


class TestNightModeCompilation(unittest.TestCase):
    def test_flashing_yellow_and_off_compile_without_collision(self):
        res = compile_source_string(NIGHT_MODE_TRAFFIC_CODE)
        self.assertTrue(
            res["valid"],
            f"Tryb nocny powinien przejść walidację bez błędu: {res.get('error_message')}",
        )
        dfa = res["dfa"]
        self.assertIsNotNone(dfa)
        self.assertEqual(len(dfa["states"]), 2)
        outputs = dfa["states"][0]["outputs"]
        self.assertEqual(outputs["Wlot_Zachod"], "YELLOW_FLASHING")
        self.assertEqual(outputs["Rowery_Przejazdy"], "YELLOW_FLASHING")
        self.assertEqual(outputs["Tramwaj_Linia_WE"], "OFF")
        self.assertEqual(outputs["Piesi_Przejscia"], "OFF")

    def test_generated_controller_runs_dry_run_for_night_mode(self):
        res = compile_source_string(NIGHT_MODE_TRAFFIC_CODE)
        self.assertTrue(res["valid"])
        ns = {}
        exec(compile(res["target_code"], "<night_mode>", "exec"), ns)
        ctrl = ns["TrafficLightController"](
            name=res["dfa"]["name"],
            directions=ns["DIRECTIONS"],
            states=ns["STATES"],
            speed=100.0,
        )
        ctrl.run(dry_run=True)


if __name__ == "__main__":
    unittest.main()
