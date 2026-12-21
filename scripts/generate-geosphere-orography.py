"""Generate the browser/server terrain asset from GeoSphere's versioned orography.

Usage: python scripts/generate-geosphere-orography.py nwp_oro-v2-1km.nc
Requires numpy and h5py (generation only, not runtime).
Source: https://public.hub.geosphere.at/public/resources/misc/nwp_oro-v2-1km.nc
GeoSphere Austria, CC BY 4.0, rounded to the nearest metre and cropped to
columns used by the provider (including the boundary grid point).
"""
import gzip
from pathlib import Path
import sys

import h5py
import numpy as np

with h5py.File(sys.argv[1]) as source:
    lat = source["latitude"][:]
    lon = source["longitude"][:]
    # Verify both axes before generating; GeoSphere's forecast coordinates must
    # match the grid used by the runtime lookup in geosphere-orography.ts.
    np.testing.assert_allclose(lat, 43.002 + np.arange(945) * 0.009, atol=1e-8, rtol=0)
    np.testing.assert_allclose(lon, 5.0317 + np.arange(1300) * 0.0135, atol=1e-8, rtol=0)
    height = source["orog"][:, 330:]
    assert np.isfinite(height).all()
    assert height.min() > -32768 and height.max() < 32767
    data = np.rint(height).astype("<i2")

# Split into north/south assets so each is small; each contains contiguous rows
# of signed little-endian 16-bit integers in metres, lat and lon ascending.
for name, rows in [("south", data[:472]), ("north", data[472:])]:
    path = Path(__file__).resolve().parents[1] / "src/providers" / f"geosphere-orography-{name}.gz"
    path.write_bytes(gzip.compress(rows.tobytes(), mtime=0))
