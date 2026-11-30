/**
 * Saved edits replace their own ancestors in normal photo lists. Keep every
 * record intact so previous versions can still be downloaded or edited again.
 * Filenames, source URLs and dates cannot establish an edit relationship.
 */
export function partitionProductPhotos(photos){
 const products=new Map(),parents=new Map(),previousRecords=new Set();
 for(const photo of photos){
  if(!photo?.productKey||!photo.id)continue;
  let byId=products.get(photo.productKey);if(!byId){byId=new Map();products.set(photo.productKey,byId);}
  // Ambiguous identifiers are not safe evidence for hiding either record.
  byId.set(photo.id,byId.has(photo.id)?null:photo);
 }
 for(const photo of photos){
  if(photo.kind!=='edited'||!photo.parentId)continue;
  const byId=products.get(photo.productKey),parent=byId?.get(photo.parentId);
  if(parent&&byId.get(photo.id)===photo)parents.set(photo,parent);
 }
 for(const photo of photos){
  const seen=new Set([photo]),ancestors=[];let cursor=photo,cyclic=false;
  while(parents.has(cursor)){
   cursor=parents.get(cursor);
   if(seen.has(cursor)){cyclic=true;break;}
   seen.add(cursor);ancestors.push(cursor);
  }
  // Corrupt cyclic chains remain visible rather than hiding all versions.
  if(!cyclic)for(const ancestor of ancestors)previousRecords.add(ancestor);
 }
 // A manually hidden edit still supersedes its source: removing a result must
 // not silently bring an older source back into registration or CSV exports.
 return {
  current:photos.filter(photo=>!photo.hidden&&(!previousRecords.has(photo)||photo.keepInCurrent===true)),
  previous:photos.filter(photo=>!photo.hidden&&previousRecords.has(photo)&&photo.keepInCurrent!==true),
 };
}
