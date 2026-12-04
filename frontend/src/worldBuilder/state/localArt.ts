export function localArt<T>(key:string,value?:T|null) {
  return new Promise<T|undefined>((resolve,reject)=>{
    const request = indexedDB.open("avensky-world-art",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("kits");
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction("kits",value===undefined?"readonly":"readwrite");
      const store=tx.objectStore("kits");
      const read=value===undefined ? store.get(key) : null;
      if (value===null) store.delete(key);
      else if (value) store.put(value,key);
      tx.oncomplete=()=>resolve(read?.result);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
