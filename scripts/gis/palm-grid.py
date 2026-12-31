"""Extract the Palm and Coronado Avenue grid from the San Diego county EDGES ZIP.

Run python3 scripts/gis/palm-grid.py tl_2025_06073_edges.zip. Output is
in world metres, east and south. These traces do not specify traffic
permissions, lane counts, heights or registered roadway positions.
"""
import json
from pathlib import Path
import runpy
import sys


source = runpy.run_path(str(Path(__file__).with_name("logan-census.py")))
CHAINS = {
    # The southbound off-ramp meets Hollister and the northbound one meets Outer Road.
    "exitCoronadoSB": [195357787, 195357790],
    "exitCoronadoNB": [637660996],
    "onCoronadoSB": [638576250, 637661934],
    "onCoronadoNB": [637661507, 636032333],
    "exitPalmSB": [195357733, 637663240],
    "exitPalmNB": [635323513, 637662741, 637662384, 637663168],
    "onPalmSB": [637663005, 637663006],
    "onPalmNB": [637663169, 635969374, 637663272, 637663273, 612895111],
    # I-5 crosses the arterials on a separate level. Shared map nodes do not imply turns.
    "i5SB": [195399671, 637662953, 637662954, 640047238, 637662304, 637661932],
    "i5NB": [636032331, 636032332, 195745160, 637663219, 637663165],
    "i5CoronadoApproachNB": [195738945, 637660979],
    "coronadoWest": [195399683, 612891659, 612891658, 195738949, 612897254, 612897253, 612897251,
        195357792, 647697476, 195373034, 195357773, 195357730, 195357710, 649321076, 649321075,
        649321038, 195355283, 195355281, 195355267, 195355263, 652229866, 652229865, 195691216,
        195355216, 195691215, 623527617, 623527616],
    # 195701148 is the short unnamed part of the boulevard across Georgia Street.
    "imperialBeachWest": [195355207, 195701148, 612870438, 612870437, 612870444, 612870443,
        195701126, 612871730, 612871729, 612870482, 195355045, 195675064, 195675063, 195355042,
        195355036, 195355034, 612869453, 612869452, 612868356, 195376648, 612868081, 612868080,
        612868313, 612868312],
    "palmWest": [637663170, 649818721, 637662932, 637662933, 636005191, 638576666, 636005216,
        636005219, 636005222, 636005225, 636005229, 636005242, 636005245, 636005248, 636005259,
        652229399, 652229485, 652229486, 652229589, 652229590, 636005278, 636005281, 636468053,
        636005291, 636005297, 636005300, 636005316, 636005319, 636005322, 636005325, 636005328,
        636005331],
    "palmEast": [612870006, 612870007, 612868059, 612868060, 612868054, 612868055, 195354991,
        612871611, 612871612, 612871630, 612871631, 195355149, 652269034, 652269035, 612871788,
        195372890, 623527691, 623527692, 195704566, 647665212, 195666568, 195686169, 195686179,
        195686180, 195686168, 195699285, 195701144, 195357675, 195357676, 195357683, 195357684,
        645483429, 612897386, 638576892, 638574023, 637662772, 637662937, 637662938, 195738940,
        635969371],
    "donaxEast": [612890370, 612890371, 612868359, 612868360, 612869478, 612869479, 655805328,
        195355018, 612871756, 612871757, 612870457, 612870458, 612871785, 612871786, 195650447,
        195355184, 195687574, 612871765, 612871766, 612870203, 612870204, 195666570, 195666571,
        195355248, 195355269, 195357697, 195357701],
    "saturn": [636005206, 195357685, 195357688, 195357703, 195357713, 195357707, 195357712],
    "saturnNorth": [195357652, 195357660, 195357662, 636005205],
    # The north part of Thermal reaches Palm farther east. Leave the median intact.
    "thermal": [195355228, 195355230, 195355270, 195355272, 195355274, 195355276, 195355278],
    "street18": [195357669, 195357678, 195357698, 649321061, 649321062, 649321174],
    "doris": [195357673, 195357679, 195357681],
    "thermalNorth": [195357641, 195357645, 195357646, 195357647, 195357644, 195357664, 195357666, 636005223],
    "street13North": [653180528, 195355142, 652229575, 652229576],
    "florenceNorth": [195355134, 195688389, 636005276],
    "carol": [195357648, 195357659],
    "cypress": [612871625, 655815534],
    "calla": [612871633, 195355147],
    # Partial. Straight 16th ends at Elm. Do not bridge the jog to the south.
    "street16": [636005247, 195355218, 195355219, 195355249, 195355251],
    "street13": [636005274, 195355150, 195355166, 195355167, 195355175, 195355177],
    "street11": [636005299, 195354986, 195355015, 195355020, 195355030, 195355032],
    "street9": [636005330, 612869980, 612869981, 195354919, 195354925, 195354927, 195354945,
        195354947],
    # Hollister from Palm bends into Outer Road before Coronado Avenue.
    "palmToHollister": [635969372, 638576657],
    "hollisterOuter": [195357754, 195686102, 195686103, 195399681, 195749719, 195739011],
    "strandCurve": [636005344, 636005347, 636005350, 644937177, 644937178, 636005356, 636468050,
        636005374],
    "palmBeach": [195354881, 195704551, 195704548, 195704541, 195704540, 612867944, 612868014,
        612868013],
    "Florida St": [636005293, 195354993, 195355017, 195355022, 195355024, 195355038],
    "10th St": [195354969, 195355000, 195355002, 195355008, 195355010],
    "12th St": [195354994, 195355026, 195355028, 195355039, 195355041],
    "Georgia St": [195355154, 195355180, 195355187, 195355199, 195355203],
    "Emory St": [612889605, 612889606, 195354996, 195354998, 195355003, 195355004],
    # Partial. Florence has no continuous source chain past Elder.
    "florencePartial": [195355146, 195355161, 195355164],
}

# The first and last source edges adjoining each ramp in travel order.
# Several I-5 merge points lie beyond the cropped freeway traces.
RAMPS = {
    "exitCoronadoSB": (640047238, 195357792),
    "exitCoronadoNB": (195738945, 195399683),
    "onCoronadoSB": (612897251, 648902101),
    "onCoronadoNB": (195399683, 636032332),
    "exitPalmSB": (195682126, 638576666),
    "exitPalmNB": (195745160, 637663170),
    "onPalmSB": (637662937, 637662954),
    "onPalmNB": (637663170, 195755614),
}


def extract(archive):
    # Single-edge north arms are oriented from their northern end to Palm.
    arms = {"alice": 636005220, "betty": 636005217, "claire": 636005214,
            "street15North": 636005258, "street16North": 636005246}
    keys = set(arms.values()) | {key for chain in (*CHAINS.values(), *RAMPS.values()) for key in chain}
    records = {key: (name, pts) for key, name, _, pts in source["streets"](archive, True) if key in keys}
    if keys - records.keys():
        raise ValueError("Missing San Diego grid edges. Use the 2025 EDGES archive.")

    # trace() matches exact geographic endpoints before projecting. Include
    # the first edge of the receiving road to orient the single-edge NB exit.
    trace = source["trace"]
    parts = {}
    for name, chain in CHAINS.items():
        if name in RAMPS:
            before, after = RAMPS[name]
            trace(records, [before, *chain, after])
        if len(chain) == 1:
            parts[name] = trace(records, [*chain, RAMPS[name][1]])[:len(records[chain[0]][1])]
        else:
            parts[name] = trace(records, chain)

    def nodes(name):
        return {tuple(records[key][1][end]) for key in CHAINS[name] for end in (0, -1)}

    # Only source endpoints count as connections. A line crossing on screen
    # or a near miss after rounding must not create a through street.
    for street in ("street9", "Emory St", "10th St", "street11", "Florida St", "12th St",
                   "street13", "Georgia St", "thermal", "street18", "saturn", "street16", "florencePartial"):
        crossing = nodes(street)
        if not crossing & nodes("palmEast") or not crossing & nodes("donaxEast"):
            raise ValueError(f"Missing Palm or Donax connection on {street}")
        south = crossing & (nodes("imperialBeachWest") | nodes("coronadoWest"))
        if bool(south) == (street in ("street16", "florencePartial")):
            raise ValueError(f"Review the southern end of {street}")

    for name, key in arms.items():
        line = records[key][1]
        if tuple(line[0]) in nodes("palmWest"):
            line = line[::-1]
        if tuple(line[-1]) not in nodes("palmWest"):
            raise ValueError(f"Missing Palm connection on {name}")
        if name in ("alice", "betty", "claire") and tuple(line[0]) not in nodes("doris"):
            raise ValueError(f"Missing Doris connection on {name}")
        parts[name] = [source["projected"](p) for p in line]

    for street in ("thermalNorth", "street13North", "florenceNorth"):
        if not nodes(street) & nodes("palmWest"):
            raise ValueError(f"Missing westbound Palm connection on {street}")
    for link, west, east in (("carol", "thermalNorth", "saturnNorth"),
                             ("cypress", "florenceNorth", "street13North"),
                             ("calla", "florenceNorth", "street13North")):
        if not all(nodes(link) & nodes(end) for end in (west, east)):
            raise ValueError(f"Missing endpoint of {link}")

    trace(records, CHAINS["palmWest"] + CHAINS["strandCurve"])
    trace(records, CHAINS["saturnNorth"] + CHAINS["saturn"])
    trace(records, CHAINS["palmBeach"][::-1] + CHAINS["palmEast"] + CHAINS["palmToHollister"]
          + CHAINS["hollisterOuter"] + CHAINS["coronadoWest"] + CHAINS["imperialBeachWest"])
    return parts


if __name__ == "__main__":
    print(json.dumps(extract(sys.argv[1]), separators=(",", ":")))
