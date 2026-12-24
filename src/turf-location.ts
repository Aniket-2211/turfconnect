import {z} from 'zod';
export const coordinatePair=z.object({latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180)});
export function queryCoords(lat:unknown,lon:unknown){
 if(typeof lat!=='string'||typeof lon!=='string'||!lat.trim()||!lon.trim())return null;
 const result=coordinatePair.safeParse({latitude:Number(lat),longitude:Number(lon)});
 return result.success?result.data:null;
}
