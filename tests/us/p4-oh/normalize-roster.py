"""Normalize Columbus's official printable roster after fetch-source finds no text.

Usage: python3 normalize-roster.py downloaded-PrintAllMunis.html
Prints the retained table body; the extract header pins SHA-256 of the original bytes.
"""

import html
import json
import pathlib
import re
import sys


def normalize(file):
    rows = []
    for part in re.split('<th rowspan="4"', pathlib.Path(file).read_text())[1:]:
        name = html.unescape(re.sub('<[^>]+>', ' ', part.split('<br')[0]))
        name = name.split('mucip_cont_address">')[1].strip()
        text = re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', part)))
        rate = re.search(r'Tax Rate: ([0-9.]+)%', text)
        factor = re.search(r'Tax Credit: ([0-9.]+)%', text)
        limit = re.search(r'Credit Limit: ([0-9.]+)%', text)
        date = re.search(r'Rate Date: (.*?) Tax Rate:', text)
        rows.append([name, date[1].strip() if date else '',
                     float(rate[1]) if rate else None,
                     float(factor[1]) if factor else None,
                     float(limit[1]) if limit else None])
    return {'columns': ['name', 'rateDate', 'taxPercent', 'creditPercent', 'creditLimitPercent'], 'rows': rows}


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    print(json.dumps(normalize(sys.argv[1]), separators=(',', ':')))
