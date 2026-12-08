import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, FlatList, KeyboardAvoidingView, Modal, PanResponder, Platform,
  Pressable, RefreshControl, ScrollView, Text, TextInput, View, useColorScheme,
} from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Switch } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  apiError, login, listInventories, createInventory, renameInventory, removeInventory,
  listItems, addItem, updateItem, removeItem, changeItem, addItemBarcode, deleteItemBarcode,
  getMetadataDefinitions, bulkUpsertMetadata, deleteMetadataValue, signOut, me,
  getFilterTemplates,evaluateFilterTemplate,getShareableUsers,getShareGroups,getContainerShares,changeUserShare,changeGroupShare,
  getMobileFilters,getMobileFilterFields,saveMobileFilter,deleteMobileFilter,getMobileTriggers,saveMobileTrigger,deleteMobileTrigger,getTriggerSubscriptions,setTriggerSubscription,
  getMobileInbox,readNotification,readAllNotifications,deleteNotification,getMobileNotificationPreferences,saveMobileNotificationPreference,getMobileApiVersion,getMobileAboutStats,getMobileSettings,
  Inventory, Item, ItemMetadata, MetadataDefinition, FilterTemplate, ShareUser, ShareGroup,MobileFilter,MobileFilterField,MobileTrigger,NotificationEntry,NotificationPreference,
} from './src/api';

const openSwipeClosers = new Set<()=>void>();
function closeOpenSwipes(){openSwipeClosers.forEach(close=>close());}

const LIGHT = {
  ink: '#17211c', muted: '#738078', green: '#176b4d', mint: '#e8f3ec',
  paper: '#f6f7f3', white: '#fff', line: '#e4e9e3', orange: '#bd633c', blue: '#2563eb', dimCard:'#edf0ed',
};
const DARK = {
  ink:'#eef3ef',muted:'#a4b1a8',green:'#80c9a5',mint:'#20392e',paper:'#111713',white:'#1b231e',line:'#34423a',orange:'#f0a184',blue:'#83adff',dimCard:'#222a25',
};
const C:{-readonly [K in keyof typeof LIGHT]:string}={...LIGHT};
type ThemeMode='light'|'dark'|'system';
const ThemeContext=createContext<{mode:ThemeMode;setMode:(mode:ThemeMode)=>void;isDark:boolean}>({mode:'system',setMode:()=>{},isDark:false});
const Auth = createContext<{ authenticated: boolean; setAuthenticated: (v: boolean) => void; user:any }>({
  authenticated: false, setAuthenticated: () => {}, user:null,
});
const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
function createStyles() { return {
  screen: { flex: 1, backgroundColor: C.paper } as const,
  pad: { padding: 20 } as const,
  h1: { fontSize: 29, fontWeight: '800' as const, color: C.ink, letterSpacing: -0.5 } as const,
  sub: { fontSize: 14, color: C.muted, marginTop: 5 } as const,
  card: { backgroundColor: C.white, borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: C.line } as const,
  input: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 13, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: C.ink, marginTop: 10 } as const,
  button: { backgroundColor: C.green, padding: 15, borderRadius: 14, alignItems: 'center' as const, marginTop: 14 } as const,
}; }
let styles = createStyles();

type CollectionType = 'inventory' | 'checklist';
type SortOrder = 'asc' | 'desc';
type SortOption = { value:string; label:string };

function Label({ children }: { children: React.ReactNode }) {
  useContext(ThemeContext);
  return <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: C.green, textTransform: 'uppercase', marginBottom: 9 }}>{children}</Text>;
}

function HighlightedText({ value, style }: { value: string; style?: object }) {
  useContext(ThemeContext);
  const parts = value.split(/(\*\*.*?\*\*)/g).filter(Boolean);
  return <Text style={style}>{parts.map((part, index) => part.startsWith('**') && part.endsWith('**')
    ? <Text key={index} style={{ color: C.green, fontWeight: '800' }}>{part.slice(2, -2)}</Text>
    : <Text key={index}>{part}</Text>)}</Text>;
}

function SortControl({ options, value, order, onValue, onOrder, priorityOrder, onPriorityOrder }: {
  options: SortOption[]; value: string; order: SortOrder; onValue: (value:string)=>void; onOrder: ()=>void;
  priorityOrder?:SortOrder; onPriorityOrder?:()=>void;
}) {
  useContext(ThemeContext);
  const [open,setOpen]=useState(false);
  const selected=options.find(option=>option.value===value)?.label ?? options[0]?.label ?? 'Nome';
  return <View style={{flexDirection:'row',alignItems:'center',gap:8,marginTop:14,marginBottom:4}}>
    <Text style={{fontSize:13,fontWeight:'600',color:C.muted}}>Ordina per</Text>
    <Pressable onPress={()=>setOpen(true)} style={{minHeight:38,flex:1,flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:C.white,borderColor:C.line,borderWidth:1,borderRadius:10,paddingHorizontal:12}}><Text style={{color:C.ink,fontWeight:'600'}}>{selected}</Text><Text style={{color:C.muted}}>⌄</Text></Pressable>
    {onPriorityOrder&&priorityOrder?<Pressable accessibilityLabel={priorityOrder==='desc'?'Priorità alta prima':'Priorità bassa prima'} onPress={onPriorityOrder} style={{height:38,alignItems:'center',justifyContent:'center',backgroundColor:C.white,borderColor:C.line,borderWidth:1,borderRadius:10,paddingHorizontal:10}}><Text style={{fontWeight:'700',color:C.ink}}>🔥 {priorityOrder==='desc'?'↓':'↑'}</Text></Pressable>:null}
    <Pressable accessibilityLabel={order==='asc'?'Ordine crescente':'Ordine decrescente'} onPress={onOrder} style={{height:38,width:42,alignItems:'center',justifyContent:'center',backgroundColor:C.white,borderColor:C.line,borderWidth:1,borderRadius:10}}><Text style={{fontSize:17}}>{order==='asc'?'↑':'↓'}</Text></Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><Pressable onPress={()=>setOpen(false)} style={{flex:1,backgroundColor:'#0005',justifyContent:'flex-end'}}><View style={{backgroundColor:C.white,borderTopLeftRadius:22,borderTopRightRadius:22,padding:20,paddingBottom:32}}><Text style={{fontSize:18,fontWeight:'800',color:C.ink,marginBottom:12}}>Ordina per</Text>{options.map(option=><Pressable key={option.value} onPress={()=>{onValue(option.value);setOpen(false)}} style={{paddingVertical:15,borderBottomWidth:1,borderBottomColor:C.line,flexDirection:'row',justifyContent:'space-between'}}><Text style={{fontSize:16,color:C.ink}}>{option.label}</Text><Text style={{color:value===option.value?C.green:C.muted}}>{value===option.value?'✓':''}</Text></Pressable>)}</View></Pressable></Modal>
  </View>;
}

function FormModal({
  visible, title, subtitle, value, onChange, onCancel, onSave, busy, placeholder = 'Nome',
  secondaryValue, onSecondaryChange, secondaryPlaceholder,
  tertiaryValue, onTertiaryChange, tertiaryPlaceholder, tertiaryKeyboardType,
  showFieldLabels=false, tertiaryStepper=false,
  children,
}: {
  visible: boolean; title: string; subtitle?: string; value: string; onChange: (value: string) => void;
  onCancel: () => void; onSave: () => void; busy?: boolean; placeholder?: string;
  secondaryValue?: string; onSecondaryChange?: (value: string) => void; secondaryPlaceholder?: string;
  tertiaryValue?: string; onTertiaryChange?: (value: string) => void; tertiaryPlaceholder?: string;
  tertiaryKeyboardType?: 'default' | 'numeric';
  showFieldLabels?:boolean; tertiaryStepper?:boolean;
  children?: React.ReactNode;
}) {
  useContext(ThemeContext);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'center', padding: 22 }}>
      <View style={{ backgroundColor: C.paper, borderRadius: 20, padding: 20, maxHeight: '88%' }}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>{title}</Text>
        {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
          {showFieldLabels?<Text style={{color:C.ink,fontWeight:'600',marginTop:15}}>Nome</Text>:null}<TextInput style={styles.input} placeholder={placeholder} value={value} onChangeText={onChange} autoFocus returnKeyType={secondaryValue !== undefined ? 'next' : 'done'} onSubmitEditing={secondaryValue !== undefined ? undefined : onSave} />
          {secondaryValue !== undefined && onSecondaryChange ? <>{showFieldLabels?<Text style={{color:C.ink,fontWeight:'600',marginTop:15}}>Descrizione</Text>:null}<TextInput style={styles.input} placeholder={secondaryPlaceholder} value={secondaryValue} onChangeText={onSecondaryChange} multiline /></> : null}
          {tertiaryValue !== undefined && onTertiaryChange ? <>{showFieldLabels?<Text style={{color:C.ink,fontWeight:'600',marginTop:15}}>{tertiaryPlaceholder??'Valore'}</Text>:null}{tertiaryStepper?<View style={{flexDirection:'row',gap:8,marginTop:10,alignItems:'center'}}><Pressable accessibilityLabel="Diminuisci quantità" onPress={()=>onTertiaryChange(String(Math.max(0,(Number.parseInt(tertiaryValue,10)||0)-1)))} style={[styles.button,{flex:1,marginTop:0,backgroundColor:C.mint}]}><Ionicons name="remove" size={24} color={C.green}/></Pressable><TextInput style={[styles.input,{flex:1,textAlign:'center',marginTop:0}]} value={tertiaryValue} onChangeText={onTertiaryChange} keyboardType={tertiaryKeyboardType}/><Pressable accessibilityLabel="Aumenta quantità" onPress={()=>onTertiaryChange(String((Number.parseInt(tertiaryValue,10)||0)+1))} style={[styles.button,{flex:1,marginTop:0}]}><Ionicons name="add" size={24} color={C.white}/></Pressable></View>:<TextInput style={styles.input} placeholder={tertiaryPlaceholder} value={tertiaryValue} onChangeText={onTertiaryChange} keyboardType={tertiaryKeyboardType} />}</> : null}
          {children}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <Pressable style={[styles.button, { flex: 1, backgroundColor: C.white, borderWidth: 1, borderColor: C.line }]} onPress={onCancel}><Text style={{ color: C.ink, fontWeight: '700' }}>Annulla</Text></Pressable>
          <Pressable style={[styles.button, { flex: 1, opacity: busy ? 0.6 : 1 }]} onPress={onSave} disabled={busy}><Text style={{ color: C.white, fontWeight: '700' }}>{busy ? 'Salvataggio…' : 'Salva'}</Text></Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function MetadataFields({definitions,values,onChange,error}:{definitions:MetadataDefinition[];values:Record<number,string>;onChange:(id:number,value:string)=>void;error:string}){
  useContext(ThemeContext);
  if(!definitions.length&&!error)return null;
  return <View style={{marginTop:20}}>
    {error?<Text style={{color:C.orange,fontSize:13}}>{error}</Text>:definitions.map(definition=>{
      const value=values[definition.id]??'';
      return <View key={definition.id} style={{marginBottom:14}}>
        <Text style={{fontWeight:'600',color:C.ink}}>{definition.label}{definition.is_required?' *':''}</Text>
        {definition.field_type==='BOOLEAN'?<View style={{flexDirection:'row',alignItems:'center',gap:8,marginTop:6}}><Switch value={value==='true'} onValueChange={checked=>onChange(definition.id,String(checked))}/><Text style={{color:C.muted}}>{value===''?'Non impostato':value==='true'?'Sì':'No'}</Text><Pressable onPress={()=>onChange(definition.id,'')}><Text style={{color:C.blue}}>Azzera</Text></Pressable></View>
          :definition.field_type==='LIST'?<MetadataListPicker options={definition.list_options} value={value} onChange={next=>onChange(definition.id,next)} />
          :definition.field_type==='DATE'?<MetadataDatePicker value={value} onChange={next=>onChange(definition.id,next)} />
          :<TextInput style={styles.input} value={value} onChangeText={text=>onChange(definition.id,text)} keyboardType={definition.field_type==='NUMBER'?'decimal-pad':'default'} placeholder={definition.description??definition.label} />}
      </View>;
    })}
  </View>;
}

function MetadataListPicker({options,value,onChange}:{options:{value:string;label:string}[];value:string;onChange:(value:string)=>void}) {
  const [open,setOpen]=useState(false);
  const selected=options.find(option=>option.value===value)?.label;
  useContext(ThemeContext);
  return <><Pressable onPress={()=>setOpen(true)} style={[styles.input,{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}]}><Text style={{color:selected?C.ink:C.muted}}>{selected??'Seleziona…'}</Text><Ionicons name="chevron-down" size={18} color={C.muted}/></Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><Pressable onPress={()=>setOpen(false)} style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}><View style={{backgroundColor:C.paper,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,paddingBottom:30,maxHeight:'75%'}}><Text style={{fontSize:18,fontWeight:'800',color:C.ink,marginBottom:8}}>Seleziona valore</Text><ScrollView>{[{value:'',label:'Nessuno'},...options].map(option=><Pressable key={option.value||'none'} onPress={()=>{onChange(option.value);setOpen(false)}} style={{paddingVertical:15,borderBottomWidth:1,borderBottomColor:C.line,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:C.ink,fontSize:16}}>{option.label}</Text><Ionicons name={value===option.value?'checkmark-circle':'ellipse-outline'} size={20} color={value===option.value?C.green:C.muted}/></Pressable>)}</ScrollView></View></Pressable></Modal>
  </>;
}

function MetadataDatePicker({value,onChange}:{value:string;onChange:(value:string)=>void}) {
  const [open,setOpen]=useState(false);
  const parsed=value?new Date(`${value}T12:00:00`):new Date();
  const date=Number.isNaN(parsed.getTime())?new Date():parsed;
  const format=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  return <><Pressable onPress={()=>setOpen(true)} style={[styles.input,{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}]}><Text style={{color:value?C.ink:C.muted}}>{value||'Seleziona data'}</Text><Ionicons name="calendar-outline" size={19} color={C.muted}/></Pressable>
    {open?(Platform.OS==='ios'?<Modal transparent animationType="slide" onRequestClose={()=>setOpen(false)}><View style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}><View style={{backgroundColor:C.paper,borderTopLeftRadius:20,borderTopRightRadius:20,padding:18}}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Pressable onPress={()=>setOpen(false)}><Text style={{color:C.muted,fontSize:16}}>Annulla</Text></Pressable><Text style={{fontWeight:'700',color:C.ink}}>Seleziona data</Text><Pressable onPress={()=>{onChange(format(date));setOpen(false)}}><Text style={{color:C.green,fontWeight:'700',fontSize:16}}>Conferma</Text></Pressable></View><DateTimePicker value={date} mode="date" display="spinner" onChange={(_,selected)=>{if(selected)onChange(format(selected));}} /></View></View></Modal>:<DateTimePicker value={date} mode="date" display="default" onChange={(event,selected)=>{setOpen(false);if(event.type==='set'&&selected)onChange(format(selected));}} />):null}
  </>;
}

function CollapsibleSection({title,summary,expanded,onToggle,children}:{title:string;summary?:string;expanded:boolean;onToggle:()=>void;children:React.ReactNode}) {
  useContext(ThemeContext);
  return <View style={{marginTop:16}}><Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{expanded}} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:10,borderBottomWidth:1,borderBottomColor:C.line}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{fontSize:15,fontWeight:'800',color:C.green,letterSpacing:1,textTransform:'uppercase'}}>{title}</Text>{summary?<Text style={{fontSize:12,color:C.muted}}>{summary}</Text>:null}</View><Ionicons name={expanded?'chevron-up':'chevron-down'} size={20} color={C.muted}/></Pressable>{expanded?<View>{children}</View>:null}</View>;
}

function ChoiceField({label,value,options,onChange}:{label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void}) {
  const [open,setOpen]=useState(false);useContext(ThemeContext);
  return <><Text style={{color:C.ink,fontWeight:'600',marginTop:12}}>{label}</Text><Pressable onPress={()=>setOpen(true)} style={[styles.input,{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}]}><Text style={{color:C.ink}}>{options.find(option=>option.value===value)?.label??value}</Text><Ionicons name="chevron-down" size={18} color={C.muted}/></Pressable><Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><Pressable onPress={()=>setOpen(false)} style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}><View style={{backgroundColor:C.paper,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,paddingBottom:30}}><Text style={{fontSize:18,fontWeight:'800',color:C.ink,marginBottom:8}}>{label}</Text><ScrollView style={{maxHeight:'65%'}}>{options.map(option=><Pressable key={option.value} onPress={()=>{onChange(option.value);setOpen(false)}} style={{paddingVertical:14,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:C.ink,fontSize:16}}>{option.label}</Text>{value===option.value?<Ionicons name="checkmark" size={20} color={C.green}/>:null}</Pressable>)}</ScrollView></View></Pressable></Modal></>;
}

function BarcodeScannerModal({visible,onClose,onCode}:{visible:boolean;onClose:()=>void;onCode:(value:string)=>void}){
  useContext(ThemeContext);
  const [permission,requestPermission]=useCameraPermissions();
  const [scanned,setScanned]=useState(false);
  useEffect(()=>{if(visible)setScanned(false);},[visible]);
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={{flex:1,backgroundColor:'#111'}}>
      <View style={{paddingTop:Platform.OS==='ios'?58:24,paddingHorizontal:18,paddingBottom:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={{fontSize:18,fontWeight:'700',color:C.white}}>Scansiona barcode</Text><Pressable onPress={onClose} style={{padding:8}}><Text style={{fontSize:16,color:C.white}}>Chiudi</Text></Pressable></View>
      {permission?.granted?<CameraView style={{flex:1}} facing="back" barcodeScannerSettings={{barcodeTypes:['ean13','ean8','upc_a','upc_e','code128','code39','qr']}} onBarcodeScanned={scanned?undefined:result=>{setScanned(true);onCode(result.data);onClose();}} />
        :<View style={{flex:1,alignItems:'center',justifyContent:'center',padding:28}}><Text style={{color:C.white,textAlign:'center',fontSize:16,marginBottom:16}}>{permission?'Consenti l’accesso alla fotocamera per leggere il codice.':'Verifico i permessi della fotocamera…'}</Text>{permission?<Pressable onPress={requestPermission} style={[styles.button,{backgroundColor:C.blue}]}><Text style={{color:C.white,fontWeight:'700'}}>Consenti fotocamera</Text></Pressable>:null}</View>}
    </View>
  </Modal>;
}

function ContainerAccessModal({visible,type,container,onClose}:{visible:boolean;type:CollectionType;container:Inventory|null;onClose:()=>void}){
  const [users,setUsers]=useState<ShareUser[]>([]);const [groups,setGroups]=useState<ShareGroup[]>([]);const [sharedUsers,setSharedUsers]=useState<ShareUser[]>([]);const [sharedGroups,setSharedGroups]=useState<string[]>([]);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  useEffect(()=>{if(!visible||!container)return;let active=true;setBusy(true);Promise.all([getShareableUsers(type,container.id),getShareGroups(),getContainerShares(type,container.id)]).then(([userRows,groupRows,shares])=>{if(!active)return;setUsers(userRows.filter(user=>user.role?.name!=='admin'));setGroups(groupRows);setSharedUsers(shares.users);setSharedGroups(shares.groups);setError('');}).catch(e=>{if(active)setError(String(apiError(e)));}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[visible,type,container?.id]);
  const toggleUser=async(username:string,share:boolean)=>{if(!container)return;try{await changeUserShare(type,container.id,username,share);setSharedUsers(rows=>share?[...rows,{username}]:rows.filter(user=>user.username!==username));}catch(e){setError(String(apiError(e)));}};
  const toggleGroup=async(group:ShareGroup,share:boolean)=>{if(!container)return;try{await changeGroupShare(type,container.id,group.id,share);setSharedGroups(rows=>share?[...rows,group.name]:rows.filter(name=>name!==group.name));}catch(e){setError(String(apiError(e)));}};
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}><View style={{maxHeight:'86%',backgroundColor:C.paper,borderTopLeftRadius:22,borderTopRightRadius:22,padding:20,paddingBottom:30}}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={{fontSize:19,fontWeight:'800',color:C.ink,flex:1}}>Accessi · {container?.name}</Text><Pressable onPress={onClose}><Ionicons name="close" size={24} color={C.ink}/></Pressable></View>{busy?<ActivityIndicator color={C.green} style={{margin:25}}/>:<ScrollView style={{marginTop:12}}>{error?<Text style={{color:C.orange,marginBottom:10}}>{error}</Text>:null}<Label>Utenti</Label>{users.map(user=>{const shared=sharedUsers.some(row=>row.username===user.username);return <Pressable key={user.username} onPress={()=>void toggleUser(user.username,!shared)} style={{minHeight:46,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{color:C.ink}}>{user.username}</Text><Ionicons name={shared?'checkbox':'square-outline'} size={21} color={shared?C.green:C.muted}/></Pressable>;})}<View style={{marginTop:18}}><Label>Gruppi</Label>{groups.map(group=>{const shared=sharedGroups.includes(group.name);return <Pressable key={group.id} onPress={()=>void toggleGroup(group,!shared)} style={{minHeight:46,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{color:C.ink}}>{group.name}</Text><Ionicons name={shared?'checkbox':'square-outline'} size={21} color={shared?C.green:C.muted}/></Pressable>;})}</View></ScrollView>}<Pressable onPress={onClose} style={styles.button}><Text style={{color:C.white,fontWeight:'700'}}>Fine</Text></Pressable></View></View></Modal>;
}

function Login() {
  useContext(ThemeContext);
  const { setAuthenticated } = useContext(Auth);
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    setError('');
    try { setBusy(true); await login(username.trim(), password); setAuthenticated(true); }
    catch (e) { setError(String(apiError(e))); }
    finally { setBusy(false); }
  };
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.screen, { justifyContent: 'center', padding: 22 }]}>
    <View style={{ alignSelf: 'center', width: '100%', maxWidth: 420, backgroundColor: C.white, padding: 24, borderRadius: 18, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink, textAlign: 'center', marginBottom: 24 }}>Login</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: '#b42318', backgroundColor: '#fef3f2', borderRadius: 9, padding: 11, marginBottom: 16 }}>{error}</Text> : null}
      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 4 }}>Username</Text>
      <TextInput style={[styles.input, { marginTop: 0, marginBottom: 18 }]} value={username} onChangeText={setU} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder="Username" returnKeyType="next" />
      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 4 }}>Password</Text>
      <TextInput style={[styles.input, { marginTop: 0 }]} value={password} onChangeText={setP} secureTextEntry autoComplete="current-password" placeholder="Password" returnKeyType="done" onSubmitEditing={submit} />
      <Pressable style={[styles.button, { backgroundColor: C.blue, opacity: busy ? 0.65 : 1 }]} onPress={submit} disabled={busy}><Text style={{ color: C.white, fontWeight: '700' }}>{busy ? 'Accesso in corso…' : 'Login'}</Text></Pressable>
    </View>
  </KeyboardAvoidingView>;
}

function Collection({ type, navigation }: { type: CollectionType; navigation: any }) {
  useContext(ThemeContext);
  const {user}=useContext(Auth);
  const [data, setData] = useState<Inventory[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modal, setModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editMode,setEditMode]=useState(false);
  const [selectedIds,setSelectedIds]=useState<number[]>([]);
  const [renameModal,setRenameModal]=useState(false);
  const [renameTarget,setRenameTarget]=useState<Inventory|null>(null);
  const [renameText,setRenameText]=useState('');
  const [accessTarget,setAccessTarget]=useState<Inventory|null>(null);
  const listRef=useRef<FlatList<Inventory>>(null);
  const canManage= user?.role?.name==='admin'||user?.role?.name==='moderator';
  const [sortBy,setSortBy]=useState<'name'|'date'|'item_count'|'created'>('created');
  const [sortOrder,setSortOrder]=useState<SortOrder>('asc');
  const [sortReady,setSortReady]=useState(false);
  const sortKey=type==='inventory'?'inventory':'checklist';
  const load = async (filter = query) => {
    try { setData(await listInventories(type, filter)); setError(''); }
    catch (e) { setError(String(apiError(e))); }
    finally { setBusy(false); setRefreshing(false); }
  };
  useEffect(() => {
    setBusy(true);
    const timer = setTimeout(() => { void load(query); }, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [type, query]);
  useEffect(()=>{
    let active=true;
    setSortReady(false);
    Promise.all([AsyncStorage.getItem(`${sortKey}_sortBy`),AsyncStorage.getItem(`${sortKey}_sortOrder`)]).then(([by,order])=>{
      if(!active)return;
      if(by==='name'||by==='date'||by==='item_count'||by==='created')setSortBy(by);
      else setSortBy('created');
      if(order==='asc'||order==='desc')setSortOrder(order); else setSortOrder('asc');
      setSortReady(true);
    }).catch(()=>{setSortBy('created');setSortOrder('asc');setSortReady(true);});
    return ()=>{active=false;};
  },[sortKey]);
  useEffect(()=>{if(sortReady){void AsyncStorage.setItem(`${sortKey}_sortBy`,sortBy);void AsyncStorage.setItem(`${sortKey}_sortOrder`,sortOrder);}},[sortKey,sortBy,sortOrder,sortReady]);
  const save = async () => {
    if (!newName.trim() || saving) return;
    try { setSaving(true); await createInventory(type, newName.trim()); setNewName(''); setModal(false); await load(); }
    catch (e) { Alert.alert('Errore', String(apiError(e))); }
    finally { setSaving(false); }
  };
  const saveRename=async()=>{if(!renameTarget||!renameText.trim()||saving)return;try{setSaving(true);await renameInventory(type,renameTarget.id,renameText.trim());setData(current=>current.map(row=>row.id===renameTarget.id?{...row,name:renameText.trim()}:row));setRenameModal(false);setRenameTarget(null);}catch(e){Alert.alert('Errore',String(apiError(e)));}finally{setSaving(false);}};
  const deleteSelected=()=>{
    const selected=data.filter(row=>selectedIds.includes(row.id));
    const empty=selected.filter(row=>(row.item_count??0)===0);
    const blocked=selected.length-empty.length;
    if(!empty.length){Alert.alert('Nessun contenitore eliminabile',`Puoi eliminare solo ${type==='inventory'?'inventari':'liste'} vuoti.`);return;}
    Alert.alert('Eliminare i contenitori vuoti?',`${empty.length} selezionati verranno eliminati.${blocked?` ${blocked} con elementi saranno mantenuti.`:''}`,[{text:'Annulla',style:'cancel'},{text:'Elimina',style:'destructive',onPress:async()=>{try{await Promise.all(empty.map(row=>removeInventory(type,row.id)));setData(current=>current.filter(row=>!empty.some(del=>del.id===row.id)));setSelectedIds([]);setEditMode(false);}catch(e){Alert.alert('Errore',String(apiError(e)));}}}]);
  };
  const visibleItems = [...data].sort((a,b)=>{
    let result=0;
    if(sortBy==='name')result=a.name.localeCompare(b.name);
    else if(sortBy==='item_count')result=(a.item_count??0)-(b.item_count??0);
    else if(sortBy==='created')result=(Date.parse(a.data_ins??'')||0)-(Date.parse(b.data_ins??'')||0);
    else result=(Date.parse(a.data_mod??'')||0)-(Date.parse(b.data_mod??'')||0);
    return sortOrder==='asc'?result:-result;
  });
  const noun = type === 'inventory' ? 'inventario' : 'checklist';
  return <SafeAreaView style={styles.screen} edges={['top']}>
    <FlatList
      ref={listRef}
      data={visibleItems} keyExtractor={x => String(x.id)} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={C.green} />}
      ListHeaderComponent={<View style={{ marginBottom: 23 }}>
        <Text style={styles.h1}>{type === 'inventory' ? 'I tuoi spazi' : 'Da fare'}</Text>
        <Text style={styles.sub}>{type === 'inventory' ? 'Ogni cosa al suo posto.' : 'Le tue checklist, sempre con te.'}</Text>
        <View style={{position:'relative',marginTop:10}}><TextInput style={[styles.input,{marginTop:0,paddingRight:query?44:14}]} placeholder={`Cerca ${type === 'inventory' ? 'inventari' : 'checklist'}`} value={query} onChangeText={setQuery} autoCapitalize="none" returnKeyType="search" />{query.length>0?<Pressable accessibilityRole="button" accessibilityLabel="Svuota ricerca" onPress={()=>setQuery('')} style={{position:'absolute',right:5,top:0,width:40,height:46,alignItems:'center',justifyContent:'center'}}><Ionicons name="close-circle" size={20} color={C.muted}/></Pressable>:null}</View>
        <SortControl options={[{value:'date',label:'Data modifica'},{value:'created',label:'Data creazione'},{value:'name',label:'Nome'},{value:'item_count',label:'Numero di elementi'}]} value={sortBy} order={sortOrder} onValue={v=>setSortBy(v as typeof sortBy)} onOrder={()=>setSortOrder(v=>v==='asc'?'desc':'asc')} />
        <View style={{ marginTop: 24 }}><Label>{visibleItems.length} {type === 'inventory' ? 'inventari' : 'checklist'}</Label></View>
        {error ? <Text accessibilityRole="alert" style={{ color: '#b42318', marginVertical: 10 }}>{error}</Text> : null}
      </View>}
      ListEmptyComponent={busy ? <ActivityIndicator color={C.green} style={{ marginTop: 30 }} /> : <View style={styles.card}><Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{query ? 'Nessun risultato' : 'Si parte da qui'}</Text><Text style={styles.sub}>{query ? 'Prova a cambiare la ricerca.' : `Usa il pulsante + per creare il tuo primo ${noun}.`}</Text></View>}
      renderItem={({ item }) => <Pressable style={[styles.card,editMode&&selectedIds.includes(item.id)?{borderColor:C.green,backgroundColor:C.mint}:null]} onPress={() => editMode?setSelectedIds(current=>current.includes(item.id)?current.filter(id=>id!==item.id):[...current,item.id]):navigation.navigate('Dettaglio', { item, type, initialQuery: query })}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {editMode?<Ionicons name={selectedIds.includes(item.id)?'checkbox':'square-outline'} size={22} color={C.green} style={{marginRight:10}}/>:null}
          <View style={{ width: 46, height: 46, backgroundColor: C.mint, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 13 }}><Text style={{ fontSize: 21 }}>{type === 'inventory' ? '▤' : '✓'}</Text></View>
          <View style={{ flex: 1 }}><Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>{item.name}</Text><Text style={styles.sub}>{item.item_count ?? 0} elementi</Text></View>
          <Text style={{ fontSize: 22, color: C.muted }}>›</Text>
        </View>
        {editMode?<View style={{flexDirection:'row',justifyContent:'flex-end',gap:8,marginTop:10}}>{canManage?<Pressable accessibilityLabel={`Gestisci accessi ${item.name}`} onPress={event=>{event.stopPropagation();setAccessTarget(item);}} style={{padding:9,borderRadius:10,backgroundColor:C.mint}}><Ionicons name="people-outline" size={20} color={C.green}/></Pressable>:null}<Pressable accessibilityLabel={`Rinomina ${item.name}`} onPress={event=>{event.stopPropagation();setRenameText(item.name);setRenameTarget(item);setRenameModal(true);}} style={{padding:9,borderRadius:10,backgroundColor:C.mint}}><Ionicons name="pencil-outline" size={20} color={C.green}/></Pressable></View>:null}
        {query && item.matching_items?.length ? <View style={{ marginTop: 13, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10, gap: 7 }}>
          {item.matching_items.slice(0, 4).map(match => <View key={match.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ color: C.green }}>•</Text><View style={{ flex: 1 }}><HighlightedText value={match.highlighted?.name ?? match.name} style={{ color: C.ink, fontWeight: '600' }} />{(match.highlighted?.description ?? match.description) ? <HighlightedText value={match.highlighted?.description ?? match.description ?? ''} style={{ color: C.muted, fontSize: 12 }} /> : null}</View><Text style={{ color: C.muted, fontSize: 12 }}>×{match.quantity}</Text></View>)}
          {item.matching_items.length > 4 ? <Text style={{ color: C.muted, fontSize: 12 }}>e altri {item.matching_items.length - 4} risultati</Text> : null}
        </View> : null}
      </Pressable>}
    />
    <View style={{position:'absolute',bottom:14,alignSelf:'center',flexDirection:'row',gap:6,padding:5,borderRadius:20,backgroundColor:C.white,borderWidth:1,borderColor:C.line,shadowColor:'#000',shadowOpacity:0.18,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:8}}>
      <Pressable accessibilityLabel="Torna in cima" onPress={()=>listRef.current?.scrollToOffset({offset:0,animated:true})} style={{height:48,width:46,borderRadius:15,backgroundColor:C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="arrow-up" size={21} color={C.ink}/></Pressable>
      {user?.role?.name!=='viewer'?<Pressable accessibilityLabel={`Crea ${noun}`} onPress={() => { setNewName(''); setModal(true); }} style={{height:48,minWidth:50,paddingHorizontal:14,borderRadius:15,backgroundColor:C.green,alignItems:'center',justifyContent:'center'}}><Ionicons name="add" size={27} color={C.white}/></Pressable>:null}
      {user?.role?.name!=='viewer'?<Pressable accessibilityLabel={editMode?'Fine selezione':'Modifica contenitori'} onPress={()=>{setEditMode(value=>!value);setSelectedIds([]);}} style={{height:48,width:48,borderRadius:15,backgroundColor:editMode?C.orange:C.blue,alignItems:'center',justifyContent:'center'}}><Ionicons name={editMode?'close':'pencil'} size={21} color={C.white}/></Pressable>:null}
      {editMode?<><Pressable accessibilityLabel="Seleziona tutti i contenitori" onPress={()=>setSelectedIds(visibleItems.map(row=>row.id))} style={{height:48,width:48,borderRadius:15,backgroundColor:C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="checkmark-done" size={22} color={C.ink}/></Pressable><Pressable accessibilityLabel="Elimina contenitori vuoti selezionati" disabled={!selectedIds.length} onPress={deleteSelected} style={{height:48,width:48,borderRadius:15,backgroundColor:selectedIds.length?'#dc2626':C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="trash-outline" size={21} color={selectedIds.length?C.white:C.muted}/></Pressable></>:null}
    </View>
    <FormModal visible={modal} title={`Nuovo ${noun}`} subtitle="Scegli un nome per riconoscerlo." value={newName} onChange={setNewName} onCancel={() => setModal(false)} onSave={save} busy={saving} placeholder={`Nome ${noun}`} />
    <FormModal visible={renameModal} title={`Rinomina ${type==='inventory'?'inventario':'lista'}`} value={renameText} onChange={setRenameText} onCancel={()=>{setRenameModal(false);setRenameTarget(null);}} onSave={saveRename} busy={saving} placeholder="Nome" />
    <ContainerAccessModal visible={Boolean(accessTarget)} type={type} container={accessTarget} onClose={()=>setAccessTarget(null)}/>
  </SafeAreaView>;
}

function SwipeableItemRow({
  item, isChecklist, onOpen, onClone, onDelete, onChangeQuantity, onToggleComplete,selectionMode=false,selected=false,onSelect=()=>{},
}: {
  item: Item; isChecklist:boolean; onOpen: () => void; onClone: () => void; onDelete: () => void;
  onChangeQuantity: (delta: number) => void; onToggleComplete:()=>void;
  selectionMode?:boolean;selected?:boolean;onSelect?:()=>void;
}) {
  useContext(ThemeContext);
  const translateX = React.useRef(new Animated.Value(0)).current;
  const [revealed, setRevealed] = useState<'edit' | 'delete' | null>(null);
  const rowTouchStartX=React.useRef(0);
  const closeSwipe=React.useCallback(()=>{setRevealed(null);Animated.spring(translateX,{toValue:0,useNativeDriver:true}).start();},[translateX]);
  useEffect(()=>{if(revealed)openSwipeClosers.add(closeSwipe);else openSwipeClosers.delete(closeSwipe);return()=>{openSwipeClosers.delete(closeSwipe);};},[revealed,closeSwipe]);
  const panResponder = React.useRef(PanResponder.create({
    // Keep the card's leading edge free for the native iOS back gesture.
    onMoveShouldSetPanResponder: (_event, gesture) => !selectionMode&&rowTouchStartX.current > 30 && Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderMove: (_event, gesture) => translateX.setValue(Math.max(-210, Math.min(80, gesture.dx))),
    onPanResponderRelease: (_event, gesture) => {
      const destination = gesture.dx < -55 ? -140 : gesture.dx > 55 ? 80 : 0;
      setRevealed(destination < 0 ? 'edit' : destination > 0 ? 'delete' : null);
      Animated.spring(translateX, { toValue: destination, useNativeDriver: true, bounciness: 4 }).start();
    },
    onPanResponderTerminate: () => { setRevealed(null); Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start(); },
  })).current;
  const close = (action: () => void) => { closeSwipe(); action(); };
  const dimmed=isChecklist?item.quantity>0:item.quantity===0;
  return <View style={{ position: 'relative', overflow: 'hidden', borderRadius: 18, marginBottom: 12 }}>
    {revealed === 'edit' ? <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 140, flexDirection: 'row' }}>
      <Pressable accessibilityLabel={`Clona ${item.name}`} onPress={() => close(onClone)} style={{ flex: 1, backgroundColor: '#e9a500', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="copy-outline" size={23} color={C.white}/></Pressable>
      <Pressable accessibilityLabel={`Modifica ${item.name}`} onPress={() => close(onOpen)} style={{ flex: 1, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="create-outline" size={24} color={C.white}/></Pressable>
    </View> : null}
    {revealed === 'delete' ? <View style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: 80 }}>
      <Pressable accessibilityLabel={`Elimina ${item.name}`} onPress={() => close(onDelete)} style={{ flex: 1, backgroundColor: '#dc2626', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={24} color={C.white}/></Pressable>
    </View> : null}
    <Animated.View {...panResponder.panHandlers} onTouchStart={event=>{rowTouchStartX.current=event.nativeEvent.pageX;if(revealed)closeSwipe();}} style={{ transform: [{ translateX }] }}>
      <View style={[styles.card, { marginBottom: 0, flexDirection: 'row', alignItems: 'center', backgroundColor:selected?C.mint:dimmed?C.dimCard:C.white }]}>
        {selectionMode?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:selected}} accessibilityLabel={`Seleziona ${item.name}`} onPress={onSelect} style={{marginRight:10}}><Ionicons name={selected?'checkbox':'square-outline'} size={23} color={C.green}/></Pressable>:null}
        <Pressable onPress={selectionMode?onSelect:undefined} style={{ flex: 1 }}><Text style={{ fontWeight: '700', fontSize: 16, color: dimmed?C.muted:C.ink }}>{item.name}</Text>{item.description ? <Text style={[styles.sub,{color:dimmed?C.muted:C.muted}]}>{item.description}</Text> : null}{item.barcodes?.length ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 3 }}>Codici · {item.barcodes.map(b => b.code).join(', ')}</Text> : null}{item.metadata_values?.filter(value=>value.display_value||value.value_text||value.value_number!=null||value.value_boolean!=null||value.value_date).map(value=><Text key={value.id??value.definition_id} style={{color:C.muted,fontSize:12,marginTop:3}} numberOfLines={1}>{value.definition_label??`Campo ${value.definition_id}`}: {value.display_value??value.value_text??value.value_number??value.value_date??(value.value_boolean==null?'':value.value_boolean?'Sì':'No')}</Text>)}{selectionMode?<View style={{flexDirection:'row',gap:12,marginTop:6}}><Pressable accessibilityLabel={`Modifica ${item.name}`} onPress={onOpen}><Ionicons name="create-outline" size={19} color={C.blue}/></Pressable><Pressable accessibilityLabel={`Clona ${item.name}`} onPress={onClone}><Ionicons name="copy-outline" size={19} color={C.orange}/></Pressable></View>:null}</Pressable>
        {isChecklist?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:item.quantity>0}} accessibilityLabel={item.quantity>0?'Segna come da completare':'Segna come completato'} onPress={onToggleComplete} style={{height:30,width:30,marginLeft:12,borderRadius:6,borderWidth:2,borderColor:item.quantity>0?C.blue:C.muted,backgroundColor:item.quantity>0?C.blue:C.white,alignItems:'center',justifyContent:'center'}}><Text style={{fontWeight:'900',fontSize:19,color:C.white}}>{item.quantity>0?'✓':''}</Text></Pressable>:<><Pressable accessibilityLabel={`Diminuisci quantità di ${item.name}`} disabled={item.quantity<=0} onPress={() => onChangeQuantity(-1)} style={{ padding: 9,opacity:item.quantity<=0?.4:1 }}><Text style={{ fontSize: 22, color: C.muted }}>−</Text></Pressable><Text style={{minWidth:24,textAlign:'center',fontWeight:'700',color:dimmed?C.muted:C.ink}}>{item.quantity}</Text><Pressable accessibilityLabel={`Aumenta quantità di ${item.name}`} onPress={() => onChangeQuantity(1)} style={{ padding: 9 }}><Text style={{ fontSize: 22, color: C.green }}>＋</Text></Pressable></>}
      </View>
    </Animated.View>
  </View>;
}

function Detail({ route, navigation }: { route: any; navigation: any }) {
  useContext(ThemeContext);
  const {user}=useContext(Auth);
  const canEdit=user?.role?.name!=='viewer';
  const { item: initialItem, type, initialQuery = '' } = route.params as { item: Inventory; type: CollectionType; initialQuery?: string };
  const [item, setItem] = useState(initialItem);
  const [items, setItems] = useState<Item[]>([]);
  const [query, setQuery] = useState(initialQuery);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Item | null>(null);
  const [cloneTarget, setCloneTarget] = useState<Item | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [priority,setPriority]=useState('0');
  const [barcodeText,setBarcodeText]=useState('');
  const [barcodeExpanded,setBarcodeExpanded]=useState(false);
  const [metadataExpanded,setMetadataExpanded]=useState(false);
  const [scannerVisible,setScannerVisible]=useState(false);
  const [metadataDefinitions,setMetadataDefinitions]=useState<MetadataDefinition[]>([]);
  const [metadataDrafts,setMetadataDrafts]=useState<Record<number,string>>({});
  const [metadataError,setMetadataError]=useState('');
  const [sortBy,setSortBy]=useState<'name'|'date'|'quantity'>('name');
  const [sortOrder,setSortOrder]=useState<SortOrder>('asc');
  const [priorityOrder,setPriorityOrder]=useState<SortOrder>('desc');
  const [barcodeFilter,setBarcodeFilter]=useState<'all'|'with'|'without'>('all');
  const [filterTemplates,setFilterTemplates]=useState<FilterTemplate[]>([]);
  const [selectedTemplateId,setSelectedTemplateId]=useState<number|''>('');
  const [metadataFilteredItemIds,setMetadataFilteredItemIds]=useState<number[]|null>(null);
  const [metadataFilterSummary,setMetadataFilterSummary]=useState('');
  const [filterModal,setFilterModal]=useState(false);
  const [templatePickerOpen,setTemplatePickerOpen]=useState(false);
  const touchStart=React.useRef<{x:number;y:number}|null>(null);
  const detailScroll=useRef<any>(null);
  const backGestureStartX=React.useRef<number|null>(null);
  const edgeBackResponder=React.useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponderCapture:(_event,gesture)=>backGestureStartX.current!==null&&backGestureStartX.current<=30&&gesture.dx>18&&Math.abs(gesture.dx)>Math.abs(gesture.dy),
    onPanResponderRelease:(_event,gesture)=>{if(gesture.dx>65)navigation.goBack();backGestureStartX.current=null;},
    onPanResponderTerminate:()=>{backGestureStartX.current=null;},
  }),[navigation]);
  const [sortReady,setSortReady]=useState(false);
  const [renameModal, setRenameModal] = useState(false);
  const [containerActionsOpen,setContainerActionsOpen]=useState(false);
  const [itemSelectionMode,setItemSelectionMode]=useState(false);
  const [selectedItemIds,setSelectedItemIds]=useState<number[]>([]);
  const [containerName, setContainerName] = useState(item.name);
  const [error, setError] = useState('');
  const load = async () => {
    try { setItems(await listItems(type, item.id)); setError(''); }
    catch (e) { setError(String(apiError(e))); }
    finally { setBusy(false); }
  };
  useEffect(() => { setBusy(true); void load(); }, [item.id, type]);
  useEffect(() => { navigation.setOptions({ title: item.name }); }, [item.name, navigation]);
  useEffect(()=>{
    let active=true;
    setSortReady(false);
    Promise.all([AsyncStorage.getItem('item_sortBy'),AsyncStorage.getItem('item_sortOrder'),AsyncStorage.getItem('item_prioritySortOrder')]).then(([by,order,priority])=>{
      if(!active)return;
      setSortBy(by==='name'||by==='quantity'||by==='date'?by:'name');
      setSortOrder(order==='desc'?'desc':'asc');
      setPriorityOrder(priority==='asc'?'asc':'desc');
      setSortReady(true);
    }).catch(()=>setSortReady(true));
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{if(sortReady){void AsyncStorage.setItem('item_sortBy',sortBy);void AsyncStorage.setItem('item_sortOrder',sortOrder);void AsyncStorage.setItem('item_prioritySortOrder',priorityOrder);}},[sortBy,sortOrder,priorityOrder,sortReady]);
  useEffect(()=>{
    getMetadataDefinitions(item.id).then(setMetadataDefinitions).catch(e=>setMetadataError(String(apiError(e))));
  },[item.id]);
  useEffect(()=>{getFilterTemplates(item.id).then(filters=>setFilterTemplates(filters.filter(filter=>!filter.validation_error&&(filter.container_type==null||filter.container_type===(type==='checklist'?'CHECKLIST':'INVENTORY'))&&(filter.scope_preview?.scope_type==='global'||filter.scope_preview?.scope_type==='all_inventories'&&type==='inventory'||filter.scope_preview?.scope_type==='all_checklists'&&type==='checklist'||filter.scope_preview?.inventories?.some(container=>container.id===item.id))))).catch(()=>setFilterTemplates([]));},[item.id,type]);
  useEffect(()=>{let active=true;if(selectedTemplateId===''){setMetadataFilteredItemIds(null);setMetadataFilterSummary('');return;}setMetadataFilteredItemIds(null);evaluateFilterTemplate(selectedTemplateId,item.id).then(result=>{if(!active)return;const ids=result.containers.find(container=>container.id===item.id)?.item_ids??[];setMetadataFilteredItemIds(ids);setMetadataFilterSummary(`${filterTemplates.find(filter=>filter.id===selectedTemplateId)?.name??'Filtro'} (${ids.length})`);}).catch(()=>{if(active){setMetadataFilteredItemIds(null);setMetadataFilterSummary('');Alert.alert('Filtro non disponibile','Impossibile applicare il filtro salvato.');}});return()=>{active=false;};},[selectedTemplateId,item.id,items,filterTemplates]);
  const openItemForm = (selected?: Item, clone = false) => {
    setEditTarget(selected && !clone ? selected : null);
    setCloneTarget(selected && clone ? selected : null);
    setIsCloning(clone);
    setName(selected ? `${selected.name}${clone ? ' (copia)' : ''}` : '');
    setDescription(selected?.description ?? '');
    setQuantity(String(type==='checklist'?(selected&&selected.quantity>0?1:0):(selected?.quantity??1)));
    setPriority(String(selected?.priority??0));
    setBarcodeText((selected?.barcodes??[]).map(value=>value.code).join('\n'));
    setBarcodeExpanded(false);
    setMetadataExpanded(false);
    setMetadataDrafts(Object.fromEntries((selected?.metadata_values??[]).map(value=>[value.definition_id,
      value.value_text??(value.value_number!=null?String(value.value_number):value.value_boolean!=null?String(value.value_boolean):value.value_date??'')])));
    setModal(true);
  };
  const saveItem = async () => {
    if (!name.trim() || saving) return;
    if(metadataError){Alert.alert('Metadati non disponibili','Controlla la connessione e riapri il contenitore prima di salvare.');return;}
    const parsedQuantity = Number.parseInt(quantity, 10);
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 0) { Alert.alert('Quantità non valida', 'Inserisci un numero intero maggiore o uguale a zero.'); return; }
    if(type==='checklist'&&parsedQuantity>1){Alert.alert('Valore non valido','Gli elementi della checklist possono essere solo da completare (0) o completati (1).');return;}
    const parsedPriority=Number.parseInt(priority,10);
    if(type==='checklist'&&(!Number.isInteger(parsedPriority)||parsedPriority < -2||parsedPriority > 2)){Alert.alert('Priorità non valida','Usa un valore da -2 a 2.');return;}
    const metadataValues:ItemMetadata[]=[];
    for(const definition of metadataDefinitions){
      const raw=(metadataDrafts[definition.id]??'').trim();
      if(definition.is_required&&!raw){Alert.alert('Campo obbligatorio',`Inserisci ${definition.label}.`);return;}
      if(!raw)continue;
      if(definition.field_type==='NUMBER'){
        const value=Number(raw);if(!Number.isFinite(value)){Alert.alert('Valore non valido',`${definition.label} deve essere numerico.`);return;}
        metadataValues.push({definition_id:definition.id,value_number:value});
      }else if(definition.field_type==='BOOLEAN')metadataValues.push({definition_id:definition.id,value_boolean:raw==='true'});
      else if(definition.field_type==='DATE')metadataValues.push({definition_id:definition.id,value_date:raw});
      else metadataValues.push({definition_id:definition.id,value_text:raw});
    }
    const barcodes=[...new Set(barcodeText.split(/[\n,;]/).map(code=>code.trim()).filter(Boolean))].map(code=>({code}));
    try {
      setSaving(true);
      if (editTarget) {
        await updateItem({ ...editTarget, name: name.trim(), description: description.trim(), quantity: parsedQuantity, priority:type==='checklist'?parsedPriority:0 });
        const currentCodes=editTarget.barcodes??[];
        await Promise.all(currentCodes.filter(current=>!barcodes.some(next=>next.code===current.code)).map(current=>deleteItemBarcode(editTarget.id,current.id)));
        await Promise.all(barcodes.filter(next=>!currentCodes.some(current=>current.code===next.code)).map(next=>addItemBarcode(editTarget.id,next.code)));
        const priorMetadata=editTarget.metadata_values??[];
        const keptIds=new Set(metadataValues.map(value=>value.definition_id));
        await Promise.all(priorMetadata.filter(value=>value.id&&!keptIds.has(value.definition_id)).map(value=>deleteMetadataValue(value.id!)));
        if(metadataValues.length)await bulkUpsertMetadata(editTarget.id,metadataValues);
      } else await addItem({
        name: name.trim(), description: description.trim(), quantity: parsedQuantity, inventory_id: item.id,
        priority: type==='checklist'?parsedPriority:0,
        barcodes,
        metadata_values: metadataValues,
      });
      setModal(false); setCloneTarget(null); setIsCloning(false); await load();
    } catch (e) { Alert.alert('Errore', String(apiError(e))); }
    finally { setSaving(false); }
  };
  const saveContainerName = async () => {
    if (!containerName.trim() || saving) return;
    try { setSaving(true); await renameInventory(type, item.id, containerName.trim()); setItem({ ...item, name: containerName.trim() }); setRenameModal(false); }
    catch (e) { Alert.alert('Errore', String(apiError(e))); }
    finally { setSaving(false); }
  };
  const deleteContainer = () => Alert.alert('Eliminare il contenitore?', `“${item.name}” e il suo contenuto verranno eliminati.`, [
    { text: 'Annulla', style: 'cancel' },
    { text: 'Elimina', style: 'destructive', onPress: async () => { try { await removeInventory(type, item.id); navigation.goBack(); } catch (e) { Alert.alert('Errore', String(apiError(e))); } } },
  ]);
  const deleteSelectedItem = (selected: Item) => Alert.alert('Eliminare l’elemento?', selected.name, [
    { text: 'Annulla', style: 'cancel' },
    { text: 'Elimina', style: 'destructive', onPress: async () => { try { await removeItem(selected.id); await load(); } catch (e) { Alert.alert('Errore', String(apiError(e))); } } },
  ]);
  const deleteSelectedItems=()=>{if(!selectedItemIds.length)return;Alert.alert('Eliminare gli elementi selezionati?',`${selectedItemIds.length} elementi verranno eliminati.`,[{text:'Annulla',style:'cancel'},{text:'Elimina',style:'destructive',onPress:async()=>{try{await Promise.all(selectedItemIds.map(removeItem));setSelectedItemIds([]);setItemSelectionMode(false);await load();}catch(e){Alert.alert('Errore',String(apiError(e)));}}}]);};
  const shownItems = items.filter(x => (metadataFilteredItemIds===null||metadataFilteredItemIds.includes(x.id))&&(barcodeFilter==='all'||(barcodeFilter==='with'?(x.barcodes?.length??0)>0:(x.barcodes?.length??0)===0))&&`${x.name} ${x.description ?? ''} ${(x.barcodes ?? []).map(b => b.code).join(' ')} ${(x.metadata_values??[]).map(value=>value.display_value??value.value_text??value.value_number??value.value_boolean??value.value_date??'').join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b)=>{
    if(type==='checklist'){
      const aDone=a.quantity>0,bDone=b.quantity>0;
      if(aDone!==bDone)return aDone?1:-1;
      const priorityDiff=(b.priority??0)-(a.priority??0);
      if(priorityDiff!==0)return priorityOrder==='desc'?priorityDiff:-priorityDiff;
    }else if((a.quantity===0)!==(b.quantity===0))return a.quantity===0?1:-1;
    let result=0;
    const effectiveSort=type==='checklist'&&sortBy==='quantity'?'name':sortBy;
    if(effectiveSort==='name')result=a.name.localeCompare(b.name);
    else if(effectiveSort==='quantity')result=a.quantity-b.quantity;
    else result=(Date.parse(a.data_mod??'')||0)-(Date.parse(b.data_mod??'')||0);
    return sortOrder==='asc'?result:-result;
  });
  return <View {...edgeBackResponder.panHandlers} onTouchStart={event=>{backGestureStartX.current=event.nativeEvent.pageX;}} style={styles.screen}>
    <ScrollView ref={detailScroll} keyboardShouldPersistTaps="handled" onTouchStart={event=>{touchStart.current={x:event.nativeEvent.pageX,y:event.nativeEvent.pageY};}} onTouchEnd={event=>{const start=touchStart.current;touchStart.current=null;if(start&&Math.hypot(event.nativeEvent.pageX-start.x,event.nativeEvent.pageY-start.y)<12)setTimeout(closeOpenSwipes,80);}} contentContainerStyle={{ padding: 20, paddingBottom: 112 }}>
      <Text style={[styles.sub,{marginTop:0}]}>{items.length} elementi · {type === 'checklist' ? 'Checklist' : 'Inventario'}</Text>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}><View style={{flex:1,position:'relative',marginTop:10}}><TextInput style={[styles.input,{flex:1,marginTop:0,paddingRight:query?44:14}]} placeholder="Cerca per nome, descrizione o codice" value={query} onChangeText={setQuery} autoCapitalize="none" returnKeyType="search" />{query.length>0?<Pressable accessibilityRole="button" accessibilityLabel="Svuota ricerca" onPress={()=>setQuery('')} style={{position:'absolute',right:5,top:0,width:40,height:46,alignItems:'center',justifyContent:'center'}}><Ionicons name="close-circle" size={20} color={C.muted}/></Pressable>:null}</View><Pressable accessibilityLabel="Filtri e ordinamento" onPress={()=>setFilterModal(true)} style={[styles.input,{width:48,height:46,padding:0,marginTop:10,alignItems:'center',justifyContent:'center'}]}><Ionicons name="options-outline" size={20} color={C.ink}/></Pressable></View>
      {(barcodeFilter!=='all'||metadataFilterSummary)?<View style={{flexDirection:'row',gap:6,marginTop:6,flexWrap:'wrap'}}>{barcodeFilter!=='all'?<Pressable onPress={()=>setBarcodeFilter('all')} style={{paddingHorizontal:10,paddingVertical:5,borderRadius:18,backgroundColor:C.mint}}><Text style={{color:C.green,fontSize:12}}>{barcodeFilter==='with'?'Con barcode':'Senza barcode'} ×</Text></Pressable>:null}{metadataFilterSummary?<Pressable onPress={()=>setSelectedTemplateId('')} style={{paddingHorizontal:10,paddingVertical:5,borderRadius:18,backgroundColor:C.mint}}><Text style={{color:C.green,fontSize:12}}>{metadataFilterSummary} ×</Text></Pressable>:null}</View>:null}
      <View style={{ marginTop: 18 }}><Label>{query ? `${shownItems.length} risultati` : 'Elementi'}</Label>
        {error ? <Text accessibilityRole="alert" style={{ color: '#b42318', marginBottom: 12 }}>{error}</Text> : null}
        {busy ? <ActivityIndicator color={C.green} /> : shownItems.length === 0 ? <View style={styles.card}><Text style={{ fontWeight: '700', color: C.ink }}>{query ? 'Nessun risultato' : 'Ancora vuoto'}</Text><Text style={styles.sub}>{query ? 'Prova con un altro termine.' : 'Aggiungi il primo elemento.'}</Text></View> : shownItems.map(x => <SwipeableItemRow key={x.id} item={x} isChecklist={type==='checklist'} selectionMode={itemSelectionMode} selected={selectedItemIds.includes(x.id)} onSelect={()=>setSelectedItemIds(current=>current.includes(x.id)?current.filter(id=>id!==x.id):[...current,x.id])} onOpen={() => openItemForm(x)} onClone={() => openItemForm(x, true)} onDelete={() => deleteSelectedItem(x)} onChangeQuantity={delta => changeItem(x, delta).then(load).catch(e => Alert.alert('Errore', String(apiError(e))))} onToggleComplete={()=>updateItem({...x,quantity:x.quantity>0?0:1}).then(load).catch(e=>Alert.alert('Errore',String(apiError(e))))} />)}
      </View>
    </ScrollView>
    <View style={{position:'absolute',bottom:14,alignSelf:'center',flexDirection:'row',gap:8,padding:5,borderRadius:20,backgroundColor:C.white,borderWidth:1,borderColor:C.line,shadowColor:'#000',shadowOpacity:0.18,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:8}}>
      <Pressable accessibilityLabel="Torna in cima" onPress={()=>detailScroll.current?.scrollTo({y:0,animated:true})} style={{height:48,width:46,borderRadius:15,backgroundColor:C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="arrow-up" size={21} color={C.ink}/></Pressable>
      <Pressable accessibilityLabel="Aggiungi elemento" onPress={()=>openItemForm()} style={{height:48,minWidth:54,paddingHorizontal:16,borderRadius:15,backgroundColor:C.green,alignItems:'center',justifyContent:'center'}}><Ionicons name="add" size={27} color={C.white}/></Pressable>
      {canEdit?<Pressable accessibilityLabel={itemSelectionMode?'Fine selezione':'Selezione multipla elementi'} onPress={()=>{setItemSelectionMode(value=>!value);setSelectedItemIds([]);}} style={{height:48,width:48,borderRadius:15,backgroundColor:itemSelectionMode?C.orange:C.blue,alignItems:'center',justifyContent:'center'}}><Ionicons name={itemSelectionMode?'close':'pencil'} size={20} color={C.white}/></Pressable>:null}
      <Pressable accessibilityLabel="Altre azioni del contenitore" accessibilityState={{expanded:containerActionsOpen}} onPress={()=>setContainerActionsOpen(true)} style={{height:48,width:52,borderRadius:15,backgroundColor:C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="ellipsis-horizontal" size={25} color={C.ink}/></Pressable>
    </View>
    <Modal visible={containerActionsOpen} transparent animationType="fade" onRequestClose={()=>setContainerActionsOpen(false)}><Pressable onPress={()=>setContainerActionsOpen(false)} style={{flex:1,backgroundColor:'#0004'}}><View style={{position:'absolute',bottom:78,alignSelf:'center',width:270,padding:8,gap:7,borderRadius:18,backgroundColor:C.white,borderWidth:1,borderColor:C.line}}>
      {itemSelectionMode?<><Pressable onPress={()=>{setSelectedItemIds(shownItems.map(entry=>entry.id));setContainerActionsOpen(false);}} style={{minHeight:45,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderRadius:12,backgroundColor:C.dimCard}}><Ionicons name="checkmark-done" size={20} color={C.ink}/><Text style={{color:C.ink,fontWeight:'600'}}>Seleziona tutti ({shownItems.length})</Text></Pressable><Pressable onPress={()=>{setSelectedItemIds([]);setContainerActionsOpen(false);}} style={{minHeight:45,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderRadius:12,backgroundColor:C.dimCard}}><Ionicons name="close-circle-outline" size={20} color={C.ink}/><Text style={{color:C.ink,fontWeight:'600'}}>Deseleziona tutti</Text></Pressable>{selectedItemIds.length?<Pressable onPress={()=>{setContainerActionsOpen(false);deleteSelectedItems();}} style={{minHeight:45,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderRadius:12}}><Ionicons name="trash-outline" size={20} color="#dc2626"/><Text style={{color:'#dc2626',fontWeight:'600'}}>Elimina selezionati ({selectedItemIds.length})</Text></Pressable>:null}</>:null}
      <Pressable onPress={()=>{setContainerActionsOpen(false);setContainerName(item.name);setRenameModal(true);}} style={{minHeight:48,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderRadius:12,backgroundColor:C.dimCard}}><Ionicons name="pencil-outline" size={20} color={C.ink}/><Text style={{color:C.ink,fontWeight:'600'}}>Rinomina {type==='inventory'?'inventario':'lista'}</Text></Pressable>
      <Pressable onPress={()=>{setContainerActionsOpen(false);deleteContainer();}} style={{minHeight:48,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderRadius:12}}><Ionicons name="trash-outline" size={20} color="#dc2626"/><Text style={{color:'#dc2626',fontWeight:'600'}}>Elimina {type==='inventory'?'inventario':'lista'}</Text></Pressable>
    </View></Pressable></Modal>
    <Modal visible={filterModal} transparent animationType="slide" onRequestClose={()=>setFilterModal(false)}><Pressable onPress={()=>setFilterModal(false)} style={{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'}}><Pressable onPress={()=>{}} style={{backgroundColor:C.paper,borderTopLeftRadius:22,borderTopRightRadius:22,padding:20,paddingBottom:34,maxHeight:'78%'}}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={{fontSize:19,fontWeight:'800',color:C.ink}}>Filtri e ordinamento</Text><Pressable onPress={()=>setFilterModal(false)}><Ionicons name="close" size={24} color={C.ink}/></Pressable></View>
      <SortControl options={[{value:'date',label:'Data modifica'},{value:'name',label:'Nome'},...(type==='inventory'?[{value:'quantity',label:'Quantità'}]:[])]} value={type==='checklist'&&sortBy==='quantity'?'name':sortBy} order={sortOrder} onValue={v=>setSortBy(v as typeof sortBy)} onOrder={()=>setSortOrder(v=>v==='asc'?'desc':'asc')} priorityOrder={type==='checklist'?priorityOrder:undefined} onPriorityOrder={type==='checklist'?()=>setPriorityOrder(v=>v==='desc'?'asc':'desc'):undefined}/>
      <Text style={{color:C.ink,fontWeight:'700',marginTop:16,marginBottom:7}}>Barcode</Text><View style={{flexDirection:'row',padding:4,borderWidth:1,borderColor:C.line,borderRadius:12}}>{([{v:'all',t:'Tutti'},{v:'with',t:'Con'},{v:'without',t:'Senza'}] as const).map(option=><Pressable key={option.v} onPress={()=>setBarcodeFilter(option.v)} style={{flex:1,padding:10,borderRadius:9,alignItems:'center',backgroundColor:barcodeFilter===option.v?C.mint:'transparent'}}><Text style={{color:barcodeFilter===option.v?C.green:C.ink,fontWeight:barcodeFilter===option.v?'700':'500'}}>{option.t}</Text></Pressable>)}</View>
      <Text style={{color:C.ink,fontWeight:'700',marginTop:16,marginBottom:7}}>Filtro metadati salvato</Text><Pressable onPress={()=>setTemplatePickerOpen(value=>!value)} style={{minHeight:46,borderWidth:1,borderColor:C.line,borderRadius:12,paddingHorizontal:12,justifyContent:'space-between',flexDirection:'row',alignItems:'center',backgroundColor:C.white}}><Text style={{color:C.ink}}>{filterTemplates.find(filter=>filter.id===selectedTemplateId)?.name??'Nessun filtro'}</Text><Ionicons name={templatePickerOpen?'chevron-up':'chevron-down'} size={18} color={C.muted}/></Pressable>{templatePickerOpen?<ScrollView style={{maxHeight:190}}>{[{id:0,name:'Nessun filtro'},...filterTemplates].map(filter=><Pressable key={filter.id||'none'} onPress={()=>{setSelectedTemplateId(filter.id||'');setTemplatePickerOpen(false);}} style={{paddingVertical:12,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:C.ink}}>{filter.name}</Text>{selectedTemplateId===filter.id?<Ionicons name="checkmark" size={20} color={C.green}/>:null}</Pressable>)}</ScrollView>:null}
      <View style={{flexDirection:'row',gap:10,marginTop:16}}><Pressable onPress={()=>{setQuery('');setBarcodeFilter('all');setSelectedTemplateId('');setSortBy('name');setSortOrder('asc');setPriorityOrder('desc');}} style={[styles.button,{flex:1,backgroundColor:C.white,borderWidth:1,borderColor:C.line}]}><Text style={{color:C.ink,fontWeight:'700'}}>Azzera</Text></Pressable><Pressable onPress={()=>setFilterModal(false)} style={[styles.button,{flex:1}]}><Text style={{color:C.white,fontWeight:'700'}}>Chiudi</Text></Pressable></View>
    </Pressable></Pressable></Modal>
    <FormModal visible={modal} title={isCloning ? 'Clona elemento' : editTarget ? 'Modifica elemento' : 'Aggiungi elemento'} subtitle={item.name} value={name} onChange={setName} secondaryValue={description} onSecondaryChange={setDescription} secondaryPlaceholder="Descrizione (facoltativa)" tertiaryValue={type==='inventory'?quantity:undefined} onTertiaryChange={type==='inventory'?setQuantity:undefined} tertiaryPlaceholder="Quantità" tertiaryKeyboardType="numeric" tertiaryStepper showFieldLabels onCancel={() => setModal(false)} onSave={saveItem} busy={saving} placeholder="Nome elemento">
      {type==='checklist'?<View style={{marginTop:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{fontSize:14,fontWeight:'600',color:C.ink}}>Completato</Text><Switch value={Number(quantity)>0} onValueChange={checked=>setQuantity(checked?'1':'0')} trackColor={{false:C.line,true:C.green}} /></View>:null}
      {type==='checklist'?<><Text style={{fontSize:14,fontWeight:'600',color:C.ink,marginTop:18}}>Priorità (da -2 a 2)</Text><TextInput style={styles.input} value={priority} onChangeText={setPriority} keyboardType="numbers-and-punctuation" placeholder="0" /></>:null}
      <CollapsibleSection title="Barcode" summary={barcodeText.trim()?`${barcodeText.split(/[\n,;]/).filter(Boolean).length} codici`:undefined} expanded={barcodeExpanded} onToggle={()=>setBarcodeExpanded(value=>!value)}>
        <View style={{marginTop:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{fontSize:14,fontWeight:'600',color:C.ink}}>Codici a barre</Text><Pressable onPress={()=>setScannerVisible(true)} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:9,backgroundColor:C.mint}}><Text style={{color:C.green,fontWeight:'700'}}>⌗ Scansiona</Text></Pressable></View>
        <TextInput style={styles.input} value={barcodeText} onChangeText={setBarcodeText} multiline placeholder="Un codice per riga" autoCapitalize="none" />
      </CollapsibleSection>
      <CollapsibleSection title="Metadati" summary={metadataDefinitions.length?`${metadataDefinitions.length} campi`:undefined} expanded={metadataExpanded} onToggle={()=>setMetadataExpanded(value=>!value)}>
        <MetadataFields definitions={metadataDefinitions} values={metadataDrafts} onChange={(id,value)=>setMetadataDrafts(current=>({...current,[id]:value}))} error={metadataError}/>
      </CollapsibleSection>
    </FormModal>
    <BarcodeScannerModal visible={scannerVisible} onClose={()=>setScannerVisible(false)} onCode={code=>setBarcodeText(current=>current.split(/[\n,;]/).map(value=>value.trim()).includes(code)?current:[current,code].filter(Boolean).join('\n'))}/>
    <FormModal visible={renameModal} title="Rinomina contenitore" value={containerName} onChange={setContainerName} onCancel={() => setRenameModal(false)} onSave={saveContainerName} busy={saving} placeholder="Nome" />
  </View>;
}

function Profile({navigation}:{navigation:any}) {
  const {user,setAuthenticated}=useContext(Auth);const {mode,setMode}=useContext(ThemeContext);
  const [section,setSection]=useState<'menu'|'notifications'|'filters'|'triggers'|'settings'|'about'>('menu');
  const [inbox,setInbox]=useState<NotificationEntry[]>([]);const [filters,setFilters]=useState<MobileFilter[]>([]);const [fields,setFields]=useState<MobileFilterField[]>([]);const [triggers,setTriggers]=useState<MobileTrigger[]>([]);const [subscriptions,setSubscriptions]=useState<{trigger_id:number;enabled:boolean}[]>([]);const [preferences,setPreferences]=useState<NotificationPreference[]>([]);const [settings,setSettings]=useState<{key:string;value:string;protected:boolean}[]>([]);const [version,setVersion]=useState('…');const [stats,setStats]=useState<any>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [filterModal,setFilterModal]=useState(false);const [filterTarget,setFilterTarget]=useState<MobileFilter|null>(null);const [filterName,setFilterName]=useState('');const [fieldKey,setFieldKey]=useState('');const [filterValue,setFilterValue]=useState('');const [filterOperator,setFilterOperator]=useState('contains');const [triggerModal,setTriggerModal]=useState(false);const [triggerName,setTriggerName]=useState('');const [triggerFilter,setTriggerFilter]=useState('');const [triggerTime,setTriggerTime]=useState('08:00');
  const canManage=Boolean(user?.role?.name&&user.role.name!=='viewer');const admin=user?.role?.name==='admin';
  const field=fields.find(item=>fieldKey===item.source+':'+item.field+':'+(item.definition_id??''))??fields.find(item=>item.field==='name')??fields[0];
  useEffect(()=>{setError('');if(section==='notifications'){setBusy(true);getMobileInbox().then(setInbox).catch(e=>setError(String(apiError(e)))).finally(()=>setBusy(false));}
    if(section==='filters'||section==='triggers'){setBusy(true);Promise.all([getMobileFilters(),getMobileFilterFields(),getMobileTriggers()]).then(([f,fd,t])=>{setFilters(f);setFields(fd);setTriggers(t);if(!fieldKey&&fd[0])setFieldKey(fd[0].source+':'+fd[0].field+':'+(fd[0].definition_id??''));}).catch(e=>setError(String(apiError(e)))).finally(()=>setBusy(false));}
    if(section==='triggers')getTriggerSubscriptions().then(setSubscriptions).catch(()=>{});
    if(section==='settings'){getMobileNotificationPreferences().then(setPreferences).catch(e=>setError(String(apiError(e))));if(admin)getMobileSettings().then(setSettings).catch(()=>{});}
    if(section==='about'){getMobileApiVersion().then(result=>setVersion(result.version)).catch(()=>setVersion('n/d'));getMobileAboutStats().then(setStats).catch(()=>setStats(null));}
  },[section,admin]);
  const loadFilters=async()=>setFilters(await getMobileFilters());
  const openFilterForm=(filter?:MobileFilter)=>{setFilterTarget(filter??null);setFilterName(filter?.name??'');const condition=filter?.conditions[0];if(condition){setFieldKey(condition.source+':'+condition.field+':'+(condition.definition_id??''));setFilterValue(condition.value==null?'':String(condition.value));setFilterOperator(condition.operator);}else{setFilterValue('');setFilterOperator(field?.operators.includes('contains')?'contains':field?.operators[0]??'equals');}setFilterModal(true);};
  const saveFilter=async()=>{if(!filterName.trim()||!field)return;let value:string|number|boolean=filterValue;if(field.field_type==='NUMBER'){value=Number(filterValue);if(filterOperator!=='is_null'&&filterOperator!=='is_not_null'&&!Number.isFinite(value)){Alert.alert('Valore non valido','Inserisci un numero.');return;}}else if(field.field_type==='BOOLEAN')value=filterValue==='true';const condition={source:field.source,field:field.field,...(field.definition_id?{definition_id:field.definition_id}:{}),operator:filterOperator,...(filterOperator==='is_null'||filterOperator==='is_not_null'?{}:{value})};try{setBusy(true);await saveMobileFilter({name:filterName.trim(),is_shared:filterTarget?.is_shared??false,container_type:filterTarget?.container_type??null,match_mode:filterTarget?.match_mode??'all',conditions:[condition]},filterTarget?.id);setFilterModal(false);setFilterTarget(null);await loadFilters();}catch(e){Alert.alert('Errore',String(apiError(e)));}finally{setBusy(false);}};
  const saveTrigger=async()=>{if(!triggerName.trim()||!triggerFilter){Alert.alert('Dati mancanti','Inserisci il nome e scegli un filtro.');return;}try{setBusy(true);await saveMobileTrigger({name:triggerName.trim(),filter_id:Number(triggerFilter),enabled:true,time:triggerTime,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Rome',weekdays:[1,2,3,4,5,6,7],inventory_ids:null,notify_mode:'always'});setTriggerModal(false);setTriggers(await getMobileTriggers());}catch(e){Alert.alert('Errore',String(apiError(e)));}finally{setBusy(false);}};
  const toggleTrigger=async(trigger:MobileTrigger)=>{try{if(trigger.can_manage){const saved=await saveMobileTrigger({name:trigger.name,filter_id:trigger.filter_id,enabled:!trigger.enabled,time:trigger.time,timezone:trigger.timezone,weekdays:trigger.weekdays,inventory_ids:trigger.inventory_ids,notify_mode:trigger.notify_mode},trigger.id);setTriggers(rows=>rows.map(row=>row.id===saved.id?saved:row));}else{const enabled=!subscriptions.find(row=>row.trigger_id===trigger.id)?.enabled;await setTriggerSubscription(trigger.id,enabled);setSubscriptions(rows=>[...rows.filter(row=>row.trigger_id!==trigger.id),{trigger_id:trigger.id,enabled}]);}}catch(e){Alert.alert('Errore',String(apiError(e)));}};
  const heading=({menu:'Profilo',notifications:'Notifiche',filters:'Gestione filtri',triggers:'Gestione trigger',settings:'Impostazioni',about:'About'} as const)[section];
  const openRows=[{id:'notifications',title:'Notifiche',icon:'notifications-outline'},{id:'filters',title:'Gestione filtri',icon:'filter-outline'},{id:'triggers',title:'Gestione trigger',icon:'time-outline'},...(admin?[{id:'settings',title:'Impostazioni',icon:'settings-outline'}]:[]),{id:'about',title:'About',icon:'information-circle-outline'}];
  return <View style={[styles.screen,styles.pad]}><ScrollView contentContainerStyle={{paddingBottom:32}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,marginBottom:16}}>{section!=='menu'?<Pressable accessibilityLabel="Indietro" onPress={()=>setSection('menu')} style={{height:42,width:42,borderRadius:12,backgroundColor:C.dimCard,alignItems:'center',justifyContent:'center'}}><Ionicons name="arrow-back" size={21} color={C.ink}/></Pressable>:null}<Text style={styles.h1}>{heading}</Text></View>
    {error?<Text style={{color:C.orange,marginBottom:12}}>{error}</Text>:null}
    {section==='menu'?<><Pressable onPress={()=>setSection('notifications')} style={[styles.card,{flexDirection:'row',alignItems:'center',gap:14}]}><Ionicons name="notifications-outline" size={22} color={C.ink}/><Text style={{fontSize:17,color:C.ink}}>Notifiche</Text><Ionicons name="chevron-forward" size={20} color={C.muted} style={{marginLeft:'auto'}}/></Pressable><View style={{marginTop:12,marginBottom:8}}><Label>Organizzazione</Label></View>{openRows.filter(row=>row.id!=='notifications').map(row=><Pressable key={row.id} onPress={()=>setSection(row.id as typeof section)} style={[styles.card,{flexDirection:'row',alignItems:'center',gap:14}]}><Ionicons name={row.icon as any} size={22} color={C.ink}/><Text style={{fontSize:17,color:C.ink}}>{row.title}</Text><Ionicons name="chevron-forward" size={20} color={C.muted} style={{marginLeft:'auto'}}/></Pressable>)}<View style={[styles.card,{marginTop:12}]}><Text style={{fontWeight:'700',color:C.ink}}>{user?.username??'Utente'}</Text><Text style={styles.sub}>{user?.role?.name??'Sessione attiva'}</Text></View></>:null}
    {section==='notifications'?<><Pressable onPress={async()=>{try{await readAllNotifications();setInbox(rows=>rows.map(row=>({...row,read_at:new Date().toISOString()})));}catch(e){setError(String(apiError(e)));}}} style={{alignSelf:'flex-end',padding:8}}><Text style={{color:C.green,fontWeight:'700'}}>Segna tutte lette</Text></Pressable>{busy?<ActivityIndicator color={C.green}/>:inbox.length?inbox.map(row=><View key={row.id} style={[styles.card,{backgroundColor:row.read_at?C.white:C.mint}]}><Text style={{fontWeight:'700',color:C.ink}}>{row.item_name??row.inventory_name}</Text><Text style={styles.sub}>{row.inventory_name} · {String(row.event?.event_type??'').replace(/_/g,' ')}</Text><Text style={{color:C.muted,fontSize:12,marginTop:4}}>{new Date(row.action_at??row.created_at).toLocaleString()}</Text><View style={{flexDirection:'row',gap:16,marginTop:10}}><Pressable onPress={async()=>{if(!row.read_at)await readNotification(row.id);const checklist=row.inventory_type==='CHECKLIST';navigation.navigate(checklist?'Checklist':'Inventari',{screen:'Dettaglio',params:{item:{id:row.event.inventory_id,name:row.inventory_name,item_count:0},type:checklist?'checklist':'inventory'}});}}><Text style={{color:C.blue,fontWeight:'700'}}>Apri</Text></Pressable><Pressable onPress={async()=>{try{await readNotification(row.id);setInbox(rows=>rows.map(entry=>entry.id===row.id?{...entry,read_at:new Date().toISOString()}:entry));}catch(e){setError(String(apiError(e)));}}}><Text style={{color:C.green,fontWeight:'700'}}>Letta</Text></Pressable><Pressable onPress={async()=>{try{await deleteNotification(row.id);setInbox(rows=>rows.filter(entry=>entry.id!==row.id));}catch(e){setError(String(apiError(e)));}}}><Text style={{color:C.orange,fontWeight:'700'}}>Elimina</Text></Pressable></View></View>):<View style={styles.card}><Text style={{color:C.ink}}>Nessuna notifica.</Text></View>}</>:null}
    {section==='filters'?<><Pressable onPress={()=>openFilterForm()} style={[styles.button,{backgroundColor:C.green,borderWidth:0,marginBottom:12}]}><Text style={{color:C.white,fontWeight:'700'}}>＋ Nuovo filtro</Text></Pressable>{busy?<ActivityIndicator color={C.green}/>:filters.map(filter=><View key={filter.id} style={styles.card}><Text style={{fontSize:17,fontWeight:'700',color:C.ink}}>{filter.name}</Text><Text style={styles.sub}>{filter.conditions.length} condizioni · {filter.scope_preview?.summary??'Filtro salvato'}</Text>{filter.validation_error?<Text style={{color:C.orange}}>{filter.validation_error}</Text>:null}<View style={{flexDirection:'row',gap:16,marginTop:10}}>{filter.can_manage&&filter.conditions.length===1?<Pressable onPress={()=>openFilterForm(filter)}><Text style={{color:C.blue,fontWeight:'700'}}>Modifica</Text></Pressable>:null}{filter.can_manage?<Pressable onPress={()=>Alert.alert('Eliminare filtro?',filter.name,[{text:'Annulla',style:'cancel'},{text:'Elimina',style:'destructive',onPress:async()=>{try{await deleteMobileFilter(filter.id);setFilters(rows=>rows.filter(row=>row.id!==filter.id));}catch(e){setError(String(apiError(e)));}}}])}><Text style={{color:C.orange,fontWeight:'700'}}>Elimina</Text></Pressable>:null}</View></View>)}{!busy&&!filters.length?<View style={styles.card}><Text style={{color:C.ink}}>Nessun filtro salvato.</Text></View>:null}</>:null}
    {section==='triggers'?<><Pressable disabled={!canManage||!filters.some(filter=>filter.can_manage&&!filter.validation_error)} onPress={()=>{const filter=filters.find(row=>row.can_manage&&!row.validation_error);setTriggerName('');setTriggerFilter(filter?String(filter.id):'');setTriggerModal(true);}} style={[styles.button,{backgroundColor:C.green,borderWidth:0,marginBottom:12,opacity:canManage?1:.5}]}><Text style={{color:C.white,fontWeight:'700'}}>＋ Nuovo trigger</Text></Pressable>{busy?<ActivityIndicator color={C.green}/>:triggers.map(trigger=><View key={trigger.id} style={styles.card}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><View style={{flex:1}}><Text style={{fontWeight:'700',fontSize:17,color:C.ink}}>{trigger.name}</Text><Text style={styles.sub}>{trigger.filter_name} · {trigger.time} · {trigger.weekdays.map(day=>['','Lun','Mar','Mer','Gio','Ven','Sab','Dom'][day]).join(', ')}</Text></View><Switch value={trigger.can_manage?trigger.enabled:(subscriptions.find(row=>row.trigger_id===trigger.id)?.enabled??false)} onValueChange={()=>void toggleTrigger(trigger)}/></View>{trigger.last_error?<Text style={{color:C.orange,fontSize:12,marginTop:6}}>{trigger.last_error}</Text>:null}{trigger.can_manage?<Pressable onPress={()=>Alert.alert('Eliminare trigger?',trigger.name,[{text:'Annulla',style:'cancel'},{text:'Elimina',style:'destructive',onPress:async()=>{try{await deleteMobileTrigger(trigger.id);setTriggers(rows=>rows.filter(row=>row.id!==trigger.id));}catch(e){setError(String(apiError(e)));}}}])} style={{alignSelf:'flex-end',padding:6}}><Text style={{color:C.orange,fontWeight:'700'}}>Elimina trigger</Text></Pressable>:null}</View>)}{!busy&&!triggers.length?<View style={styles.card}><Text style={{color:C.ink}}>Nessun trigger disponibile.</Text></View>:null}</>:null}
    {section==='settings'?<><View style={styles.card}><Label>Tema</Label><View style={{flexDirection:'row',gap:8}}>{([{value:'light',label:'☀︎ Chiaro'},{value:'dark',label:'☾ Scuro'},{value:'system',label:'◐ Sistema'}] as const).map(option=><Pressable key={option.value} accessibilityState={{selected:mode===option.value}} onPress={()=>setMode(option.value)} style={{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',paddingHorizontal:4,borderRadius:12,borderWidth:1,borderColor:mode===option.value?C.green:C.line,backgroundColor:mode===option.value?C.mint:C.white}}><Text style={{fontSize:11,color:C.ink}}>{option.label}</Text></Pressable>)}</View></View><Text style={{fontSize:18,fontWeight:'800',color:C.ink,marginTop:12}}>Notifiche Inbox</Text><Text style={styles.sub}>Push native non ancora configurate. Le preferenze Inbox vengono salvate sul server.</Text>{preferences.map(row=><View key={row.event_type} style={styles.card}><Text style={{fontWeight:'700',color:C.ink}}>{({item_quantity_changed:'Quantità / spunte',item_updated:'Modifiche agli elementi',inventory_updated:'Inventari / liste',filter_trigger_matched:'Avvisi da trigger'} as Record<string,string>)[row.event_type]}</Text><View style={{flexDirection:'row',gap:8,marginTop:10}}>{([{value:false,label:'Disattiva'},{value:true,label:'Inbox'}]).map(choice=><Pressable key={String(choice.value)} onPress={async()=>{const next={...row,in_app_enabled:choice.value,push_enabled:false};try{await saveMobileNotificationPreference(next);setPreferences(rows=>rows.map(item=>item.event_type===row.event_type?next:item));}catch(e){setError(String(apiError(e)));}}} style={{flex:1,padding:9,alignItems:'center',borderRadius:10,backgroundColor:(choice.value?row.in_app_enabled:!row.in_app_enabled)?C.mint:C.dimCard}}><Text style={{color:C.ink}}>{choice.label}</Text></Pressable>)}</View></View>)}{admin?<View style={styles.card}><Label>Impostazioni server (sola lettura)</Label>{settings.map(row=><View key={row.key} style={{paddingVertical:7,borderBottomWidth:1,borderColor:C.line}}><Text style={{fontSize:12,color:C.muted}}>{row.key}</Text><Text style={{color:C.ink}}>{row.protected?'••••••':row.value}</Text></View>)}</View>:null}<View style={[styles.card,{marginTop:12}]}><Label>Account</Label><Text style={{fontSize:18,fontWeight:'700',color:C.ink}}>{user?.username??'Utente'}</Text><Text style={styles.sub}>{user?.email??'Sessione attiva'}</Text><Pressable style={[styles.button,{marginTop:14,backgroundColor:C.white,borderColor:C.line}]} onPress={()=>Alert.alert('Esci','Vuoi terminare la sessione?',[{text:'Annulla',style:'cancel'},{text:'Esci',style:'destructive',onPress:async()=>{await signOut();setAuthenticated(false);}}])}><Text style={{color:C.orange,fontWeight:'700'}}>Esci dall’account</Text></Pressable></View></>:null}
    {section==='about'?<><View style={styles.card}><Text style={{fontSize:18,fontWeight:'800',color:C.ink}}>Home Inventory</Text><Text style={styles.sub}>Versione backend: {version}</Text><Text style={styles.sub}>Versione app: 1.0.0</Text><Text style={{color:C.blue,marginTop:8}}>github.com/NHWS-Org/home-inventory</Text></View><View style={styles.card}><Text style={{fontWeight:'700',color:C.ink}}>Community</Text>{stats?.available?<Text style={styles.sub}>Installazioni attive negli ultimi {stats.active_window_days} giorni: {stats.active_installations}</Text>:<Text style={styles.sub}>Statistiche non disponibili o telemetria non attiva.</Text>}<Text style={{fontSize:12,color:C.muted,marginTop:10}}>Statistiche aggregate e anonime.</Text></View></>:null}
    </ScrollView>
    {filterModal?<FormModal visible={filterModal} title={filterTarget?'Modifica filtro':'Nuovo filtro'} value={filterName} onChange={setFilterName} onCancel={()=>{setFilterModal(false);setFilterTarget(null);}} onSave={saveFilter} busy={busy} placeholder="Nome filtro"><ChoiceField label="Campo" value={field?field.source+':'+field.field+':'+(field.definition_id??''):''} options={fields.map(item=>({value:item.source+':'+item.field+':'+(item.definition_id??''),label:item.label}))} onChange={value=>{setFieldKey(value);const next=fields.find(item=>value===item.source+':'+item.field+':'+(item.definition_id??''));setFilterOperator(next?.operators.includes('contains')?'contains':next?.operators[0]??'equals');}}/><ChoiceField label="Operatore" value={filterOperator} options={(field?.operators??[]).filter(op=>op!=='between').map(op=>({value:op,label:({equals:'Uguale a',not_equals:'Diverso da',contains:'Contiene',not_contains:'Non contiene',gt:'Maggiore di',gte:'Almeno',lt:'Minore di',lte:'Al massimo',is_null:'Vuoto',is_not_null:'Valorizzato'} as Record<string,string>)[op]??op}))} onChange={setFilterOperator}/>{filterOperator!=='is_null'&&filterOperator!=='is_not_null'?(field?.field_type==='BOOLEAN'?<ChoiceField label="Valore" value={filterValue} options={[{value:'true',label:'Sì'},{value:'false',label:'No'}]} onChange={setFilterValue}/>:field?.field_type==='LIST'?<ChoiceField label="Valore" value={filterValue} options={field.list_options??[]} onChange={setFilterValue}/>:field?.field_type==='DATE'?<MetadataDatePicker value={filterValue} onChange={setFilterValue}/>:<TextInput style={styles.input} value={filterValue} onChangeText={setFilterValue} placeholder="Valore" keyboardType={field?.field_type==='NUMBER'?'decimal-pad':'default'}/>):null}</FormModal>:null}
    {triggerModal?<FormModal visible={triggerModal} title="Nuovo trigger" value={triggerName} onChange={setTriggerName} onCancel={()=>setTriggerModal(false)} onSave={saveTrigger} busy={busy} placeholder="Nome trigger"><ChoiceField label="Filtro" value={triggerFilter} options={filters.filter(filter=>filter.can_manage&&!filter.validation_error).map(filter=>({value:String(filter.id),label:filter.name}))} onChange={setTriggerFilter}/><Text style={{color:C.ink,fontWeight:'600',marginTop:12}}>Orario</Text><TextInput style={styles.input} value={triggerTime} onChangeText={setTriggerTime} placeholder="08:00"/><Text style={styles.sub}>Il trigger verrà pianificato ogni giorno e su tutti i contenitori compatibili. Modifiche avanzate dall’app web.</Text></FormModal>:null}
  </View>;
}

function CollectionStack({ type }: { type: CollectionType }) {
  useContext(ThemeContext);
  return <Stack.Navigator screenOptions={{ headerTintColor: C.green, headerStyle: { backgroundColor: C.paper }, headerShadowVisible: false, contentStyle: { backgroundColor: C.paper } }}>
    <Stack.Screen name="Elenco" options={{ headerShown: false }}>{p => <Collection {...p} type={type} />}</Stack.Screen>
    <Stack.Screen name="Dettaglio" component={Detail} options={({ route }: any) => ({ title: route.params.item.name, gestureEnabled: false })} />
  </Stack.Navigator>;
}

function MainTabs() {
  useContext(ThemeContext);
  return <Tabs.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: C.green, tabBarInactiveTintColor: C.muted, tabBarStyle: { height: 88, paddingTop: 10, paddingBottom: 23, backgroundColor: C.white, borderTopColor: C.line }, tabBarLabelStyle: { fontSize: 11, fontWeight: '700' } }}>
    <Tabs.Screen name="Inventari" options={{ tabBarLabel: 'Inventari', tabBarIcon: ({ color }) => <Text style={{ fontSize: 19, color }}>▤</Text> }}>{() => <CollectionStack type="inventory" />}</Tabs.Screen>
    <Tabs.Screen name="Checklist" options={{ tabBarLabel: 'Checklist', tabBarIcon: ({ color }) => <Text style={{ fontSize: 19, color }}>✓</Text> }}>{() => <CollectionStack type="checklist" />}</Tabs.Screen>
    <Tabs.Screen name="Profilo" component={Profile} options={{ tabBarLabel: 'Profilo', tabBarIcon: ({ color }) => <Text style={{ fontSize: 18, color }}>●</Text> }} />
  </Tabs.Navigator>;
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser,setCurrentUser]=useState<any>(null);
  const [ready, setReady] = useState(false);
  const [themeMode,setThemeMode]=useState<ThemeMode>('system');
  const [themeLoaded,setThemeLoaded]=useState(false);
  const systemScheme=useColorScheme();
  const isDark=themeMode==='dark'||(themeMode==='system'&&systemScheme==='dark');
  Object.assign(C,isDark?DARK:LIGHT);
  styles=createStyles();
  useEffect(()=>{AsyncStorage.getItem('theme-mode').then(value=>{if(value==='light'||value==='dark'||value==='system')setThemeMode(value);}).finally(()=>setThemeLoaded(true));},[]);
  useEffect(()=>{if(themeLoaded)void AsyncStorage.setItem('theme-mode',themeMode);},[themeMode,themeLoaded]);
  useEffect(() => {
    SecureStore.getItemAsync('access_token').then(async token => {
      if (!token) return;
      try { setCurrentUser(await me()); setAuthenticated(true); }
      catch { await SecureStore.deleteItemAsync('access_token'); }
    }).finally(() => setReady(true));
  }, []);
  useEffect(()=>{if(authenticated)me().then(setCurrentUser).catch(()=>setCurrentUser(null));else setCurrentUser(null);},[authenticated]);
  if (!ready) return <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={C.green} /></View>;
  return <Auth.Provider value={{ authenticated, setAuthenticated,user:currentUser }}>
    <ThemeContext.Provider value={{mode:themeMode,setMode:setThemeMode,isDark}}>
      <NavigationContainer theme={{ ...DefaultTheme, dark:isDark, colors: { ...DefaultTheme.colors, background: C.paper, primary: C.green, card:C.white, text:C.ink, border:C.line } }}>
        <StatusBar style={isDark?'light':'dark'} />
        {authenticated ? <MainTabs /> : <Login />}
      </NavigationContainer>
    </ThemeContext.Provider>
  </Auth.Provider>;
}
