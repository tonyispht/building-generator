"""Open every USDZ with Pixar's usd-core, and check zip alignment (required by the USDZ spec)."""
import json, sys, zipfile
from pathlib import Path
from pxr import Usd, UsdGeom

files = list(Path('test/out/exports').rglob('*.usdz'))
failures = []
for f in files:
    stage = Usd.Stage.Open(str(f))
    meshes = [p for p in stage.Traverse() if p.IsA(UsdGeom.Mesh)] if stage else []
    if not meshes:
        failures.append(f'{f}: no meshes')
    with zipfile.ZipFile(f) as z:
        raw = f.read_bytes()
        for i in z.infolist():
            start = i.header_offset + 30 + int.from_bytes(raw[i.header_offset + 26:i.header_offset + 28], 'little') + int.from_bytes(raw[i.header_offset + 28:i.header_offset + 30], 'little')
            if i.compress_type != 0 or start % 64:
                failures.append(f'{f}: {i.filename} not stored/aligned')
    if 'cm_zup' in str(f) and (UsdGeom.GetStageUpAxis(stage) != 'Z' or abs(UsdGeom.GetStageMetersPerUnit(stage) - 0.01) > 1e-9):
        failures.append(f'{f}: header says {UsdGeom.GetStageUpAxis(stage)} {UsdGeom.GetStageMetersPerUnit(stage)}')
print(f'{len(files)} USDZ files opened with usd-core')
print('FAILURES:' if failures else 'ALL CHECKS PASSED', *failures[:20], sep='\n')
sys.exit(1 if failures else 0)
