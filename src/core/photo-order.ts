/** Move one visible photo to the target position without changing selections. */
export function movePhotoIds(ids:string[],source:string,target:string){
 const from=ids.indexOf(source),to=ids.indexOf(target);
 if(from<0||to<0||from===to||new Set(ids).size!==ids.length)return ids;
 const next=[...ids];next.splice(from,1);next.splice(to,0,source);return next;
}
