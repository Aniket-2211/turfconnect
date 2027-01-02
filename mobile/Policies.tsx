import React,{useState} from 'react';
import {Alert,Linking,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
type Policy={slug:string;label:string;title:string;sections:[string,string][];links:{label:string;url:string}[]};
const data=require('./policies.json') as {updated:string;supportEmail:string;policies:Policy[]};
export function PolicyLinks(){
 const [selected,Select]=useState<Policy|null>(null);
 const open=(url:string)=>{void Linking.openURL(url).catch(()=>Alert.alert('Unable to open link','Please open the address in your browser or email app.'))};
 return <View style={s.root}><View style={s.links}>{data.policies.map(p=><Pressable key={p.slug} accessibilityRole="button" style={s.linkButton} onPress={()=>Select(p)}><Text style={s.link}>{p.label}</Text></Pressable>)}</View>
 <Modal visible={selected!==null} animationType="slide" onRequestClose={()=>Select(null)}>
 <SafeAreaView style={s.modal} edges={['top','bottom','left','right']}>{selected&&<>
 <View style={s.header}><Text accessibilityRole="header" style={s.title}>{selected.title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close policy" style={s.close} onPress={()=>Select(null)}><Text style={s.closeText}>Close</Text></Pressable></View>
 <ScrollView key={selected.slug} contentContainerStyle={s.content}><Text style={s.date}>Updated {data.updated}</Text>{selected.sections.map(([heading,body])=><View key={heading} style={s.section}><Text accessibilityRole="header" style={s.heading}>{heading}</Text><Text style={s.body}>{body}</Text></View>)}{selected.links.map(l=><Pressable accessibilityRole="link" key={l.url} onPress={()=>open(l.url)} style={s.linkButton}><Text style={s.link}>{l.label}</Text></Pressable>)}<Text style={s.heading}>Support</Text><Pressable accessibilityRole="link" style={s.linkButton} onPress={()=>open('mailto:'+data.supportEmail)}><Text style={s.link}>{data.supportEmail}</Text></Pressable></ScrollView>
 </>}</SafeAreaView></Modal></View>;
}
const s=StyleSheet.create({root:{borderTopWidth:1,borderTopColor:'#dce7df',paddingTop:6},links:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',columnGap:12},linkButton:{minHeight:38,justifyContent:'center',paddingHorizontal:3},link:{fontSize:12,color:'#176843',fontWeight:'600',textDecorationLine:'underline'},modal:{flex:1,backgroundColor:'#f5f7f5'},header:{flexDirection:'row',alignItems:'center',backgroundColor:'#06482f',padding:12,gap:10},title:{flex:1,fontSize:18,fontWeight:'800',color:'#fff'},close:{minHeight:44,minWidth:58,alignItems:'center',justifyContent:'center'},closeText:{fontSize:14,fontWeight:'700',color:'#fff'},content:{padding:16,paddingBottom:32,gap:14},date:{fontSize:12,color:'#526b5a'},section:{gap:5},heading:{fontSize:16,fontWeight:'700',color:'#16392a'},body:{fontSize:14,lineHeight:21,color:'#263d31'}});
