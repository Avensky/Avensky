"""Bake Mini San Diego's relief, shoreline and satellite image from its source manifest."""
from pathlib import Path

from bake_city_survey import main

if __name__ == "__main__":
    main(Path(__file__).with_name("city-surveys") / "mini-san-diego.json")
