// Vite pre-transform for an isolated audit build. All timestamps are page performance.now().
function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw Error('Expected one exact parser anchor: ' + from);
  return source.replace(from,to);
}
const internals = `
const roadAuditBuffers = new WeakMap();
const roadAuditUrl = url => typeof url === 'string' && /\\/models\\/roads\\/Road_(?:Narrow_Oneway|Wide_Twoway)\\//.test(url);
function roadAuditEvent(url, event, extra = {}) {
  if (!url) return;
  (globalThis.auditRoadParserEvents ??= []).push({at: performance.now(), event, url, ...extra});
}
`;
export function roadPhaseParser(mode) {
  if (!['stock','candidate'].includes(mode)) throw Error('Pass stock or candidate as parser audit mode');
  const modules = new Set();
  return {name:'audit-road-parser-clocks',enforce:'pre',transform(input,id) {
    const path=id.split('?')[0];
    if (path.endsWith('/three-stdlib/loaders/GLTFLoader.js')) {
      modules.add('loader');
      let code = internals + input;
      code = replaceOnce(code, '    this.manager.itemStart(url);',
        '    if (roadAuditUrl(url)) roadAuditEvent(url,"load-request");\n    this.manager.itemStart(url);');
      code = replaceOnce(code, '        try {\n          scope.parse(',
        '        try {\n          if (roadAuditUrl(url)) {roadAuditBuffers.set(data,url);roadAuditEvent(url,"glb-bytes");}\n          scope.parse(');
      code = replaceOnce(code, '    parser.fileLoader.setRequestHeader(this.requestHeader);',
        '    parser.__auditRoadURL = roadAuditBuffers.get(data);\n    roadAuditEvent(parser.__auditRoadURL,"parser-start");\n    parser.fileLoader.setRequestHeader(this.requestHeader);');
      code = replaceOnce(code, '      assignExtrasToUserData(result, json);',
        '      assignExtrasToUserData(result, json);\n      roadAuditEvent(parser.__auditRoadURL,"afterRoot-enter");');
      code = replaceOnce(code, '        for (const scene of result.scenes) {',
        '        roadAuditEvent(parser.__auditRoadURL,"afterRoot-settled");\n        for (const scene of result.scenes) {');
      code = replaceOnce(code, '        onLoad(result);',
        '        roadAuditEvent(parser.__auditRoadURL,"parser-ready");\n        onLoad(result);');
      code = replaceOnce(code, '      parser.associations.set(texture, { textures: textureIndex });',
        `      if (parser.__auditRoadURL) {
        const detail={path:parser.options.path,url:parser.__auditRoadURL,textureIndex,imageIndex:sourceIndex,bufferView:sourceDef.bufferView,name:sourceDef.name};
        roadAuditEvent(parser.__auditRoadURL,"decoded-texture",detail);
        globalThis.auditRoadCrashTexture?.(texture.image,detail);
      }
      parser.associations.set(texture, { textures: textureIndex });`);
      return code;
    }
    if (path.endsWith('/src/assets/roadTextureSources.ts')) {
      modules.add('pool');
      let code = input;
      code=replaceOnce(code, '  const bytes = await parser.getDependency("bufferView", view);',
        `  const audit = (event, extra = {}) => {
    if (parser.__auditRoadURL) (globalThis.auditRoadParserEvents ??= []).push({at: performance.now(),event,url:parser.__auditRoadURL,view,...extra});
  };
  audit("digest-request");
  const bytes = await parser.getDependency("bufferView", view);
  audit("digest-bytes-ready", {bytes: bytes?.byteLength});`);
      code=replaceOnce(code,'  const hash = await crypto.subtle.digest("SHA-256", bytes);',
        `  audit("sha-call");
  const computing = crypto.subtle.digest("SHA-256", bytes);
  audit("sha-submitted");
  const hash = await computing;
  audit("sha-ready");`);
      return code;
    }
  },generateBundle() {
    if (!modules.has('loader') || modules.has('pool') !== (mode === 'candidate')) throw Error('Road parser audit transformed wrong modules: '+[...modules]);
  }};
}
