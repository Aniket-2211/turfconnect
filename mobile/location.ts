import * as Location from 'expo-location';
export type Coords={latitude:number;longitude:number};
export async function getCurrentCoords():Promise<Coords>{
 const permission=await Location.requestForegroundPermissionsAsync();
 if(permission.status!=='granted')throw Error('Location permission was declined. Choose your area instead.');
 const loc=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
 return {latitude:loc.coords.latitude,longitude:loc.coords.longitude};
}
export function coordsFromInputs(lat:string,lon:string):Coords|undefined{
 if(!lat.trim()&&!lon.trim())return undefined;
 if(!lat.trim()||!lon.trim())throw Error('Enter both latitude and longitude.');
 const latitude=Number(lat),longitude=Number(lon);
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude< -90||latitude>90||longitude< -180||longitude>180)throw Error('Enter valid turf coordinates.');
 return {latitude,longitude};
}
