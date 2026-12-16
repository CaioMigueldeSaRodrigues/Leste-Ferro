import {createClient, type SupabaseClient} from '@supabase/supabase-js'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const configured=Boolean(url&&key)
let instance:SupabaseClient|null=null
export function browserClient(){if(!url||!key)throw Error('Configure as variáveis do Supabase.');return instance??=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}
export function requestClient(token:string){if(!url||!key)throw Error('Supabase não configurado');return createClient(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})}
