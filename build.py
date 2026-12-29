import pathlib
import sys

root = pathlib.Path(__file__).parent
s = root / 'src'
t = (s / 'index.html').read_text(encoding='utf-8')
for marker, files in (('/*WINDPLOTS_CSS*/', ['windplots.css','replay.css','replayxy.css','deskui.css','workbench.css','shell.css']), ('/*CORE*/', ['core.js']), ('/*CORE2*/', ['core2.js', 'core3.js', 'storage.js', 'cloudtransfer.js', 'cloudsessions.js', 'clouddocs.js', 'cloudlibrary.js', 'formulas.js', 'workspace.js', 'boatscope.js', 'sessionflow.js', 'seasondata.js', 'targetadvice.js', 'reportdraft.js', 'regattadata.js', 'docx.js', 'reportview.js', 'phasetable.js', 'folderimport.js', 'calibrationcurrent.js', 'calibrationpreview.js', 'windplotdata.js', 'tackangles.js','replaydata.js']), ('/*UI*/', ['trackmap.js','ui.js','calibrationplots.js','windplots.js','tackangleview.js','linked.js']), ('/*APP*/', ['app1.js', 'app2.js', 'app3.js', 'app4.js', 'pivot.js', 'boats.js', 'workflow.js', 'studio.js', 'dayreport.js', 'reportedit.js', 'regatta.js', 'seasonlab.js', 'racetools.js', 'prepdesk.js', 'eventdesk.js','replayxy.js','replaycompare.js','replay.js','sheets.js','deskui.js','workbench.js','folderdialog.js'])):
    if t.count(marker) != 1:
        raise SystemExit(f'Expected exactly one {marker} build marker')
    t = t.replace(marker, '\n'.join((s / f).read_text(encoding='utf-8') for f in files))
out = root / 'SailLens.html'
if '--check' in sys.argv:
    if out.read_bytes() != t.encode('utf-8'):
        raise SystemExit('SailLens.html is stale; run python build.py')
else:
    out.write_bytes(t.encode('utf-8'))
print(len(t.encode('utf-8')) // 1024, 'kB')
