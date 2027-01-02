import {PolicyLinks} from './Policies';
import React from 'react';
import {ActivityIndicator,Image,Pressable,ScrollView,StyleSheet,Text,TextInput,useWindowDimensions,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
export type EntryMode='player'|'owner';
type Props={mode:EntryMode;setMode:(v:EntryMode)=>void;email:string;setEmail:(v:string)=>void;password:string;setPassword:(v:string)=>void;onAuth:(action:'login'|'register')=>void;onGuest:()=>void;notice:string;restoring:boolean;restoreNeeded:boolean;onRetry:()=>void;onForget:()=>void};
export function WelcomeScreen(p:Props){
 const {width}=useWindowDimensions();const [show,Show]=React.useState(false);const [create,Create]=React.useState(false);
 const owner=p.mode==='owner',heroWidth=Math.min(width,600);
 return <SafeAreaView style={s.root} edges={['top','left','right','bottom']}>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
 <View style={{width:heroWidth,height:heroWidth*0.61,overflow:'hidden',alignSelf:'center',backgroundColor:'#003b29'}}>
 <Image source={require('./assets/welcome-reference.webp')} accessible accessibilityLabel="TurfConnect logo" resizeMode="stretch" style={{width:heroWidth,height:heroWidth*1536/864}}/>
 </View>
 <View style={s.panel}>
 {p.restoring?<><ActivityIndicator color="#0a673f"/><Text style={s.muted}>Restoring secure session…</Text></>:p.restoreNeeded?<><Text style={s.title}>Welcome back</Text><Text style={s.muted}>Reconnect to restore your saved session.</Text><Pressable style={s.primary} onPress={p.onRetry}><Text style={s.white}>Retry saved session</Text></Pressable><Pressable style={s.outline} onPress={p.onForget}><Text style={s.label}>Forget saved session</Text></Pressable></>:<>
 <Text style={s.title}>{create?(owner?'Register your turf':'Create an account'):(owner?'Turf owner sign in':'Welcome back')}</Text>
 <View style={s.switch}><Pressable style={[s.segment,!owner&&s.selected]} onPress={()=>{p.setMode('player');Create(false)}}><Ionicons name="person-outline" size={15} color={!owner?'white':'#105d39'}/><Text style={!owner?s.selectedText:s.label}>Player</Text></Pressable><Pressable style={[s.segment,owner&&s.selected]} onPress={()=>{p.setMode('owner');Create(false)}}><Ionicons name="storefront-outline" size={15} color={owner?'white':'#105d39'}/><Text style={owner?s.selectedText:s.label}>Turf owner</Text></Pressable></View>
 <View style={s.field}><Ionicons name="mail-outline" size={19} color="#103d2a"/><TextInput style={s.input} accessibilityLabel="Email" placeholder="Email address" placeholderTextColor="#777" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" value={p.email} onChangeText={p.setEmail}/></View>
 <View style={s.field}><Ionicons name="lock-closed-outline" size={19} color="#103d2a"/><TextInput style={s.input} accessibilityLabel="Password (12+ characters)" placeholder="Password" placeholderTextColor="#777" secureTextEntry={!show} value={p.password} onChangeText={p.setPassword}/><Pressable hitSlop={8} accessibilityLabel={show?'Hide password':'Show password'} onPress={()=>Show(!show)}><Ionicons name={show?'eye-off-outline':'eye-outline'} size={21} color="#3b4b43"/></Pressable></View>
 {create&&<Text style={s.muted}>Use at least 12 characters for your password.{owner?' You can publish your turf after creating your account.':''}</Text>}
 <Pressable accessibilityRole="button" style={s.primary} onPress={()=>p.onAuth(create?'register':'login')}><Text style={s.white}>{create?(owner?'Create turf owner account':'Register'):'Sign in'}</Text></Pressable>
 <Pressable accessibilityRole="button" style={s.textButton} onPress={()=>Create(!create)}><Text style={s.label}>{create?'Already registered? Sign in':owner?'Register your turf':'Create an account'}</Text></Pressable>
 {owner?<Text style={s.muted}>No separate registration fee. Existing commission and booking rules apply; no online payment is collected now.</Text>:<><View style={s.dividerRow}><View style={s.line}/><Text style={s.muted}>or</Text><View style={s.line}/></View><Pressable accessibilityRole="button" style={s.outline} onPress={p.onGuest}><Ionicons name="person-outline" size={20} color="#105d39"/><Text style={s.label}>Continue as guest</Text></Pressable></>}
 </>}
 {!!p.notice&&<Text accessibilityLiveRegion="polite" style={s.muted}>{p.notice}</Text>}
 <PolicyLinks/>
 </View></ScrollView></SafeAreaView>
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#034a30'},scroll:{flexGrow:1,backgroundColor:'#e4f1e6',paddingBottom:14},panel:{alignSelf:'center',width:'94%',maxWidth:560,backgroundColor:'#fff',borderRadius:24,padding:16,paddingVertical:18,gap:10,marginTop:-2},title:{fontSize:26,fontWeight:'800',color:'#052f21',textAlign:'center',marginBottom:2},switch:{flexDirection:'row',padding:3,borderRadius:10,backgroundColor:'#e9f2eb',gap:4},segment:{flex:1,minHeight:34,borderRadius:8,flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center'},selected:{backgroundColor:'#0b663f'},selectedText:{color:'#fff',fontSize:12,fontWeight:'700'},field:{flexDirection:'row',gap:10,alignItems:'center',borderWidth:1,borderColor:'#ced8d0',borderRadius:11,paddingHorizontal:12,minHeight:46,backgroundColor:'#fafbfa'},input:{fontSize:15,color:'#19352a',paddingVertical:8,minWidth:0,flex:1},primary:{minHeight:44,backgroundColor:'#075735',borderRadius:10,justifyContent:'center',alignItems:'center',paddingHorizontal:8},white:{fontSize:15,fontWeight:'800',color:'#fff',textAlign:'center'},label:{color:'#125a39',fontSize:13,fontWeight:'700',textAlign:'center'},textButton:{minHeight:30,alignItems:'center',justifyContent:'center'},outline:{minHeight:44,borderRadius:10,borderWidth:1,borderColor:'#196343',flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center'},muted:{fontSize:12,lineHeight:17,color:'#546b5e',textAlign:'center'},dividerRow:{flexDirection:'row',alignItems:'center',gap:11},line:{flex:1,height:1,backgroundColor:'#d6ded7'}});
