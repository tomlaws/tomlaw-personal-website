import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

export function canonicalWorldInput(path,data){
  return path.endsWith('.glb')?data:data.toString('utf8').replace(/\r\n/g,'\n');
}

export async function worldSourceHash(){
  const files=['package-lock.json'];
  for(const directory of ['src/harbour','public/hk-models']){
    for(const name of (await readdir(directory)).sort())if(/\.(?:mjs|js|glb)$/.test(name))files.push(`${directory}/${name}`);
  }
  const hash=createHash('sha256');
  for(const path of files.sort()){
    hash.update(path);
    const data=await readFile(path);
    // Git may check text out with CRLF on Windows; hash the canonical LF
    // content so prepared assets stay valid across development and CI.
    hash.update(canonicalWorldInput(path,data));
  }
  return hash.digest('hex');
}
