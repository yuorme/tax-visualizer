"""Reproduce the compact geography extract from the five pinned official downloads.

Usage: python normalize-geography.py OH-PL.zip OH-place.zip OH-schools.geojson OH-pop.csv OH-jedd.geojson
Requires shapely 2.0.7 and pyshp 3.1.10; prints JSON, without downloading or modifying files.
Block sums are lossless sufficient statistics for the P3a allocation, not new population estimates.
"""

import collections
import csv
import hashlib
import io
import json
import pathlib
import sys
import zipfile

import shapefile
from shapely.geometry import Point, shape
from shapely.strtree import STRtree


def normalize(pl_file, place_file, school_file, pop_file, jedd_file):
    archive = zipfile.ZipFile(place_file)
    reader = shapefile.Reader(
        shp=io.BytesIO(archive.read("tl_2025_39_place.shp")),
        dbf=io.BytesIO(archive.read("tl_2025_39_place.dbf")),
    )
    places = [
        (row.record.as_dict(), shape(row.shape.__geo_interface__))
        for row in reader.iterShapeRecords()
        if row.record.as_dict()["CLASSFP"].startswith("C")
    ]
    schools = [
        (row["properties"], shape(row["geometry"]))
        for row in json.loads(pathlib.Path(school_file).read_text())["features"]
    ]
    place_tree = STRtree([row[1] for row in places])
    school_tree = STRtree([row[1] for row in schools])
    jedd_raw = json.loads(pathlib.Path(jedd_file).read_text())["features"]
    jedd_features = [
        {k: row["properties"][k] for k in ("jedd_id", "name", "active")}
        for row in jedd_raw
    ]
    jedds = [(str(row["properties"]["jedd_id"]), shape(row["geometry"])) for row in jedd_raw]
    jedd_tree = STRtree([row[1] for row in jedds])
    populations = list(csv.DictReader(open(pop_file, encoding="utf8")))
    # 99990 is the published county balance, not an incorporated place.
    parts = {
        (row["COUNTY"], row["PLACE"])
        for row in populations
        if row["SUMLEV"] == "157" and row["PLACE"] != "99990"
    }
    groups = collections.defaultdict(list)
    jedd_block_counts = collections.defaultdict(lambda: [0, 0, 0])
    nearest_school = []
    archive = zipfile.ZipFile(pl_file)
    for line in archive.open("ohgeo2020.pl"):
        row = line.decode().strip().split("|")
        if row[2] != "750":
            continue
        block, county, residents = row[9], row[14], int(row[90])
        point = Point(float(row[93]), float(row[92]))
        matches = place_tree.query(point, predicate="intersects").tolist()
        matches = [i for i in matches if (county, places[i][0]["PLACEFP"]) in parts]
        assert len(matches) <= 1, ("ambiguous municipality", block, matches)
        place = places[matches[0]][0]["PLACEFP"] if matches else "99999"
        matches = school_tree.query(point, predicate="intersects").tolist()
        assert len(matches) <= 1, ("ambiguous school district", block, matches)
        if not matches:
            nearest = int(school_tree.nearest(point))
            matches = [nearest]
            if residents:
                nearest_school.append([
                    block, residents, schools[nearest][0]["TAXID"],
                    schools[nearest][1].distance(point),
                ])
        district = schools[matches[0]][0]
        school = district["TAXID"].strip()
        if not school:
            assert district["LEA_ID"] == "99997" and district["NAME"] == "Not a School District"
            school = "9999"
        jedd_ids = tuple(sorted({jedds[i][0] for i in jedd_tree.query(point, predicate="intersects")}))
        for jedd_id in jedd_ids:
            jedd_block_counts[jedd_id][0] += 1
            jedd_block_counts[jedd_id][1] += int(residents > 0)
            jedd_block_counts[jedd_id][2] += residents
        groups[(county, place, school, jedd_ids)].append((block, residents))
    group_rows = []
    for (county, place, school, jedd_ids), blocks in sorted(groups.items()):
        digest_input = "".join(f"{block},{pop}\n" for block, pop in sorted(blocks)).encode()
        group_rows.append([
            county, place, school, len(blocks), sum(pop for _, pop in blocks),
            hashlib.sha256(digest_input).hexdigest(),
            list(jedd_ids),
        ])
    selected = [
        [row["SUMLEV"], row["COUNTY"], row["PLACE"], row["NAME"], int(row["POPESTIMATE2025"])]
        for row in populations if row["SUMLEV"] in ("040", "050", "157", "162")
    ]
    return {
        "originalSha256": {
            name: hashlib.sha256(pathlib.Path(file).read_bytes()).hexdigest()
            for name, file in zip(("blocks", "places", "schools", "population", "jedds"),
                                  (pl_file, place_file, school_file, pop_file, jedd_file))
        },
        "columns": ["county", "place", "schoolTaxId", "blockCount", "population2020", "sortedBlockSha256", "jeddIds"],
        "groups": group_rows,
        "nearestSchool": nearest_school,
        "jeddFeatures": jedd_features,
        "jeddBlockCountColumns": ["allBlocks", "populatedBlocks", "population2020"],
        "jeddBlockCounts": dict(sorted(jedd_block_counts.items())),
        "populationColumns": ["sumlev", "county", "place", "name", "population2025"],
        "population": selected,
    }


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit(__doc__)
    print(json.dumps(normalize(*sys.argv[1:]), ensure_ascii=False, separators=(",", ":")))
