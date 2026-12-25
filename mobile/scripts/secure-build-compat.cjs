const fs=require('node:fs');
const path=require('node:path');
const expoCliRoot=path.dirname(require.resolve('@expo/cli/package.json'));
const cliVersion=require('@expo/cli/package.json').version;
if(cliVersion!=='54.0.28')throw Error('Unexpected Expo CLI version: '+cliVersion);
const target=path.join(expoCliRoot,'build/src/utils/npm.js');
const original=fs.readFileSync(target,'utf8');
const before=`    await pipeline(stream, transformStream, (0, _tar().extract)({
        cwd,
        filter,
        onentry: (0, _createFileTransform.createEntryResolver)(name),
        strip: strip ?? 1
    }, fileList));`;
const after=`    // TurfConnect: tar 8 consumes an input stream rather than returning a Writable.
    await Promise.all([
        pipeline(stream, transformStream),
        (0, _tar().extract)({
            input: transformStream,
            cwd,
            filter,
            onEntry: (0, _createFileTransform.createEntryResolver)(name),
            strip: strip ?? 1
        }, fileList)
    ]);`;
if(original.includes(after)){console.log('Expo tar 8 adapter already applied');/* continue with Metro */}
if(!original.includes(after)) {
 if(!original.includes(before)||original.split(before).length!==2)throw Error('Expected Expo archive adapter not found; refusing to patch');
 fs.writeFileSync(target,original.replace(before,after));
}
console.log('Expo tar 8 adapter applied');

// Metro 0.83 calls image-size with a local file path for some asset inputs.
// Keep those reads in the build tool, with v2 parsing the actual bytes.
const metroTarget=path.join(path.dirname(require.resolve('metro/package.json')),'src/Assets.js');
let metroSource=fs.readFileSync(metroTarget,'utf8');
const marker='const imageSize=(arg,...rest)=>lib.imageSize';
if(!metroSource.includes(marker)){
 const pattern=/require\(["']image-size["']\)/g;
 if(!pattern.test(metroSource))throw Error('Metro image-size import not found; refusing to patch');
 metroSource=metroSource.replace(pattern,`((() => {const lib=require("image-size"); const imageSize=(arg,...rest)=>lib.imageSize(typeof arg==="string"?require("node:fs").readFileSync(arg):arg,...rest); return Object.assign(imageSize,lib,{default:imageSize,imageSize});})())`);
 fs.writeFileSync(metroTarget,metroSource);
}
console.log('Metro image-size v2 adapter applied');
