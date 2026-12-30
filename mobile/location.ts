import * as Location from 'expo-location';
export type Coords={latitude:number;longitude:number};
export async function getCurrentCoords():Promise<Coords>{
 const permission=await Location.requestForegroundPermissionsAsync();
 if(permission.status!=='granted')throw Error('Location permission was declined. Choose your area instead.');
 if(!await Location.hasServicesEnabledAsync())throw Error('Turn on device location or choose your area.');
 // Request a real foreground fix, including GPS on devices without network location.
 // Bound the wait and unsubscribe so an unavailable provider cannot lock the UI.
 return new Promise<Coords>((resolve,reject)=>{
  let subscription:Location.LocationSubscription|undefined,finished=false;
  const finish=(error?:Error,coords?:Coords)=>{
   if(finished)return;finished=true;clearTimeout(timer);subscription?.remove();
   if(error)reject(error);else resolve(coords!);
  };
  const timer=setTimeout(()=>finish(Error('Location unavailable. Try again or choose your area.')),30000);
  void Location.watchPositionAsync({accuracy:Location.Accuracy.High,timeInterval:1000,distanceInterval:0,mayShowUserSettingsDialog:false},loc=>{
   if(Number.isFinite(loc.coords.latitude)&&Number.isFinite(loc.coords.longitude))
    finish(undefined,{latitude:loc.coords.latitude,longitude:loc.coords.longitude});
  },reason=>finish(Error(reason||'Location unavailable. Choose your area.'))).then(s=>{
   subscription=s;if(finished)s.remove();
  },err=>finish(err instanceof Error?err:Error(String(err))));
 });
}
export function coordsFromInputs(lat:string,lon:string):Coords|undefined{
 if(!lat.trim()&&!lon.trim())return undefined;
 if(!lat.trim()||!lon.trim())throw Error('Enter both latitude and longitude.');
 const latitude=Number(lat),longitude=Number(lon);
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude< -90||latitude>90||longitude< -180||longitude>180)throw Error('Enter valid turf coordinates.');
 return {latitude,longitude};
}
