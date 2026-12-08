import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const api = axios.create({ baseURL: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000/api', timeout: 15000 });
api.interceptors.request.use(async config => {
  const token = await SecureStore.getItemAsync('access_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(r => r, async error => {
  if (error.response?.status === 401) await SecureStore.deleteItemAsync('access_token');
  return Promise.reject(error);
});
export type ItemMetadata = { id?:number; item_id?:number; definition_id:number; definition_label?:string|null; value_text?:string|null; value_number?:number|null; value_boolean?:boolean|null; value_date?:string|null; display_value?:string|null };
export type MetadataDefinition = { id:number; key:string; label:string; description?:string|null; field_type:'TEXT'|'NUMBER'|'BOOLEAN'|'DATE'|'LIST'; list_options:{value:string;label:string}[]; sort_order:number; is_required:boolean; is_active:boolean };
export type Item = { id:number; name:string; description?:string|null; quantity:number; priority:number; inventory_id:number; net_qty?:number|null; data_ins?:string; data_mod?:string; barcodes?:{id:number;code:string;format?:string|null}[]; metadata_values?:ItemMetadata[]; highlighted?:{name:string;description?:string|null} };
export type Inventory = { id:number; name:string; item_count?:number; version_num?:number; data_ins?:string; data_mod?:string; matching_items?:Item[]|null };
export type FilterTemplate = { id:number; name:string; container_type:'INVENTORY'|'CHECKLIST'|null; validation_error?:string|null; scope_preview:{scope_type:string;inventories:{id:number}[]} };
export type ShareUser = {username:string;role?:{name:string}};
export type ShareGroup = {id:number;name:string};
export type MobileFilterField = {field:string;label:string;source:'item'|'metadata';field_type:'TEXT'|'NUMBER'|'BOOLEAN'|'DATE'|'LIST';definition_id?:number;operators:string[];container_types:('INVENTORY'|'CHECKLIST')[];list_options?:{value:string;label:string}[]};
export type MobileFilter = {id:number;name:string;description?:string;is_shared:boolean;container_type:'INVENTORY'|'CHECKLIST'|null;match_mode:'all'|'any';conditions:{source:'item'|'metadata';field:string;definition_id?:number;operator:string;value?:string|number|boolean|null;range_from?:unknown;range_to?:unknown}[];can_manage:boolean;validation_error?:string|null;trigger_count:number;scope_preview?:{summary:string}};
export type MobileTrigger = {id:number;name:string;filter_id:number;filter_name:string;enabled:boolean;time:string;timezone:string;weekdays:number[];inventory_ids:number[]|null;notify_mode:'always'|'changed';can_manage:boolean;last_error?:string|null;next_run_at?:string|null};
export type NotificationEntry = {id:number;created_at:string;action_at?:string;read_at:string|null;inventory_type:'INVENTORY'|'CHECKLIST';inventory_name:string;item_name:string|null;event:any};
export type NotificationPreference = {event_type:'item_quantity_changed'|'item_updated'|'inventory_updated'|'filter_trigger_matched';in_app_enabled:boolean;push_enabled:boolean};
export async function login(username:string,password:string) {
  const body = new URLSearchParams({username,password});
  const {data} = await api.post('/auth/login', body, {headers:{'Content-Type':'application/x-www-form-urlencoded','X-Client-Timezone':Intl.DateTimeFormat().resolvedOptions().timeZone || ''}});
  await SecureStore.setItemAsync('access_token', data.access_token);
}
export async function me() { return (await api.get('/auth/me')).data; }
export async function listInventories(type:'inventory'|'checklist',filter='') { return (await api.get<Inventory[]>(`/${type}/`,{params:filter?{filtro:filter}:{}})).data; }
export async function createInventory(type:'inventory'|'checklist',name:string) { return (await api.post(`/${type}/`,{name})).data; }
export async function renameInventory(type:'inventory'|'checklist',id:number,name:string) { await api.patch(`/${type}/${id}`,{name}); }
export async function removeInventory(type:'inventory'|'checklist',id:number) { await api.delete(`/${type}/${id}`); }
export async function listItems(type:'inventory'|'checklist',id:number) { return (await api.get<Item[]>(`/${type}/item/${id}/`)).data; }
export async function addItem(item:Pick<Item,'name'|'quantity'|'inventory_id'> & {description?:string;priority?:number;barcodes?:{code:string;format?:string|null}[];metadata_values?:ItemMetadata[]}) { return (await api.post('/item/',item)).data; }
export async function updateItem(item:Item) { return (await api.patch(`/item/${item.id}`,{name:item.name,description:item.description||'',quantity:item.quantity,priority:item.priority,inventory_id:item.inventory_id})).data; }
export async function removeItem(itemId:number) { await api.delete(`/item/${itemId}`,{data:{confirm:true}}); }
export async function changeItem(item:Item, delta:number) { return (await api.patch(`/item/${item.id}`,{name:item.name,description:item.description,quantity:Math.max(0,item.quantity+delta),priority:item.priority,inventory_id:item.inventory_id})).data; }
export async function addItemBarcode(itemId:number,code:string,format?:string|null) { return (await api.post(`/item/${itemId}/barcodes`,{code,format:format??null})).data; }
export async function deleteItemBarcode(itemId:number,barcodeId:number) { await api.delete(`/item/${itemId}/barcodes/${barcodeId}`); }
export async function getMetadataDefinitions(inventoryId:number) { return (await api.get<MetadataDefinition[]>('/metadata/applicable',{params:{inventory_id:inventoryId}})).data; }
export async function bulkUpsertMetadata(itemId:number,values:ItemMetadata[]) { return (await api.put<ItemMetadata[]>('/metadata/values/bulk-upsert',{item_id:itemId,values})).data; }
export async function deleteMetadataValue(valueId:number) { await api.delete(`/metadata/values/${valueId}`); }
export async function getFilterTemplates(inventoryId:number) { return (await api.get<FilterTemplate[]>('/filters',{params:{inventory_id:inventoryId}})).data; }
export async function evaluateFilterTemplate(filterId:number,inventoryId:number) { return (await api.post<{containers:{id:number;item_ids:number[]}[]}>(`/filters/${filterId}/evaluate`,{inventory_id:inventoryId,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Rome'})).data; }
export async function getShareableUsers(type:'inventory'|'checklist',id:number) { return (await api.get<ShareUser[]>(`/user/users/shareable/${id}`)).data; }
export async function getShareGroups() { return (await api.get<ShareGroup[]>('/user/groups/')).data; }
export async function getContainerShares(type:'inventory'|'checklist',id:number) { const base=type==='inventory'?'/inventory':'/checklist'; const [users,groups]=await Promise.all([api.get<ShareUser[]>(`${base}/share/${id}`),api.get<string[]>(`${base}/share_group/${id}`)]);return {users:users.data,groups:groups.data}; }
export async function changeUserShare(type:'inventory'|'checklist',id:number,username:string,share:boolean) { const base=type==='inventory'?'/inventory':'/checklist'; return share?api.post(`${base}/share/${id}/${encodeURIComponent(username)}`):api.delete(`${base}/share/${id}/${encodeURIComponent(username)}`); }
export async function changeGroupShare(type:'inventory'|'checklist',id:number,groupId:number,share:boolean) { const base=type==='inventory'?'/inventory':'/checklist'; return share?api.post(`${base}/share_group/${id}/${groupId}`):api.delete(`${base}/share_group/${id}/${groupId}`); }
export async function getMobileFilters() { return (await api.get<MobileFilter[]>('/filters')).data; }
export async function getMobileFilterFields() { return (await api.get<MobileFilterField[]>('/filters/fields')).data; }
export async function saveMobileFilter(input:Omit<MobileFilter,'id'|'can_manage'|'validation_error'|'trigger_count'|'scope_preview'>,id?:number) { return id?(await api.patch<MobileFilter>(`/filters/${id}`,input)).data:(await api.post<MobileFilter>('/filters',input)).data; }
export async function deleteMobileFilter(id:number) { await api.delete(`/filters/${id}`); }
export async function getMobileTriggers() { return (await api.get<MobileTrigger[]>('/triggers')).data; }
export async function saveMobileTrigger(input:Omit<MobileTrigger,'id'|'filter_name'|'can_manage'|'last_error'|'next_run_at'>,id?:number) { return id?(await api.patch<MobileTrigger>(`/triggers/${id}`,input)).data:(await api.post<MobileTrigger>('/triggers',input)).data; }
export async function deleteMobileTrigger(id:number) { await api.delete(`/triggers/${id}`); }
export async function getTriggerSubscriptions() { return (await api.get<{trigger_id:number;enabled:boolean}[]>('/triggers/subscriptions')).data; }
export async function setTriggerSubscription(id:number,enabled:boolean) { await api.put(`/triggers/${id}/subscription`,{enabled}); }
export async function getMobileInbox(offset=0) { return (await api.get<NotificationEntry[]>('/notifications',{params:{limit:50,offset}})).data; }
export async function readNotification(id:number) { await api.put(`/notifications/${id}/read`); }
export async function readAllNotifications() { await api.put('/notifications/read-all'); }
export async function deleteNotification(id:number) { await api.delete(`/notifications/${id}`); }
export async function getMobileNotificationPreferences() { return (await api.get<NotificationPreference[]>('/notifications/preferences')).data; }
export async function saveMobileNotificationPreference(row:NotificationPreference) { await api.put(`/notifications/preferences/${row.event_type}`,{in_app_enabled:row.in_app_enabled,push_enabled:row.push_enabled}); }
export async function getMobileApiVersion() { return (await api.get<{version:string}>('/system/version')).data; }
export async function getMobileAboutStats() { return (await api.get<{available:boolean;active_installations:number|null;active_window_days:number|null;countries:{country:string;n:number}[];versions:{version:string;n:number}[];channels:{channel:string;n:number}[]}>('/system/about-stats')).data; }
export async function getMobileSettings() { return (await api.get<{key:string;value:string;protected:boolean}[]>('/settings/settings')).data; }
export async function signOut() { await SecureStore.deleteItemAsync('access_token'); }
export function apiError(error:unknown) {
  if (axios.isAxiosError(error)) return error.response?.data?.detail || (error.code === 'ERR_NETWORK' ? 'Connessione al server non riuscita. Verifica rete e certificato HTTPS del server.' : error.message);
  return 'Si è verificato un errore.';
}
