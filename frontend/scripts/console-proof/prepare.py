from pathlib import Path
import shutil,sys
checkout,fixture,stock,mode=map(Path,sys.argv[1:])
def replace_exact(path,old,new):
 source=path.read_text()
 assert source.count(old)==1,(str(path),old)
 path.write_text(source.replace(old,new))
runner=checkout/'frontend/scripts/audit-world-entry.mjs'
old='  if (limitScript) await page.addInitScript({ content: limitScript });'
replace_exact(runner,old,"  if (process.env.HARBOR_AUDIT_JS) await page.addInitScript({path:process.env.HARBOR_AUDIT_JS});\n"+old)
old='    restored = revived;'
replace_exact(runner,old,old+"\n    if (captured && process.env.HARBOR_AUDIT_JS) await writeFile(join(output,'experiment.json'),JSON.stringify(await page.evaluate(()=>window.harborAuditResults())));")
if str(mode)=='visual':
 c=Path('frontend/src/vehicles/cockpit')
 shutil.copyfile(fixture/'console-oracle-module.ts',checkout/c/'oracleConsoleCandidates.ts')
 for src,dst in [('nativeConsole','oracleStockConsole'),('nativeConsoleNavigation','oracleStockNavigation'),('brzDisplayMaterial','oracleStockMaterial')]:
  shutil.copyfile(stock/c/(src+'.ts'),checkout/c/(dst+'.ts'))
 replace_exact(checkout/c/'oracleStockConsole.ts','from "./brzDisplayMaterial"','from "./oracleStockMaterial"')
 for name in ('nativeConsole','nativeConsoleNavigation'):
  replace_exact(checkout/c/'BrzDriverCockpit.tsx','from "./'+name+'"','from "./oracleConsoleCandidates"')
 old='      current.console.update(data, {'
 replace_exact(checkout/c/'BrzDriverCockpit.tsx',old,'      (window as any).auditConsoleLegacyRaw = [map, useMapTelemetryStore.getState(), navigation.destination, navigation.mission, roadClosures(map?.authored_layout, network.snapshot)];\n'+old)
