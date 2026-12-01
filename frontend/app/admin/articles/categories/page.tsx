'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import { Button } from '@/components/ui/button';
import { adminRequest, has, type Access, type Page } from '@/services/admin';
import { categoryList, type Category, type CategoryInput } from '@/services/articles';
import { adminHref, useAdminBasePath } from '@/lib/admin-path';

const blank:CategoryInput={name:'',slug:'',description:'',status:'active'};
export default function CategoriesPage(){return <AdminShell permission="article_categories:view" title="文章分类">{access=><CategoriesView access={access}/>}</AdminShell>}
function CategoriesView({access}:{access:Access}){
  const adminBasePath=useAdminBasePath();
  const [page,setPage]=useState(1),[result,setResult]=useState<Page<Category>|null>(null),[selected,setSelected]=useState<Category|null>(null),[form,setForm]=useState<CategoryInput>(blank),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const refresh=useCallback(async()=>{setError('');try{setResult(await categoryList(page))}catch(e){setError(e instanceof Error?e.message:'分类加载失败。')}},[page]);
  useEffect(()=>{queueMicrotask(()=>{void refresh()})},[refresh]);
  const act=async(fn:()=>Promise<unknown>,message:string)=>{setBusy(true);setError('');setNotice('');try{await fn();setNotice(message);setEditing(false);setSelected(null);setForm(blank);await refresh()}catch(e){setError(e instanceof Error?e.message:'操作失败。')}finally{setBusy(false)}};
  const save=(e:FormEvent)=>{e.preventDefault();void act(()=>adminRequest(selected?`article-categories/${selected.id}`:'article-categories',selected?'PUT':'POST',form),selected?'分类已保存。':'分类已创建。')};
  const remove=(item:Category)=>{if(!window.confirm(`确认删除 ${item.name}？被文章引用的分类无法删除。`))return;void act(()=>adminRequest(`article-categories/${item.id}`,'DELETE'),'分类已删除。')};
  return <div className="space-y-5"><Link href={adminHref('/admin/articles',adminBasePath)} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16}/>返回文章</Link><div className="flex justify-end">{has(access,'article_categories:create')&&<Button onClick={()=>{setSelected(null);setForm(blank);setEditing(true)}}><Plus size={16}/>新建分类</Button>}</div>
    {error&&<p role="alert" className="text-sm text-[var(--bad)]">{error}<Button className="ml-3" variant="outline" onClick={()=>void refresh()}>重试</Button></p>}{notice&&<p role="status" className="text-sm text-[var(--good)]">{notice}</p>}
    {!result&&!error?<p role="status">正在加载分类…</p>:result&&<><p className="text-sm text-muted-foreground">共 {result.total} 个分类</p><div className="overflow-x-auto rounded-md border border-border"><table className="admin-table"><thead><tr><th>名称</th><th>Slug</th><th>状态</th><th>操作</th></tr></thead><tbody>{result.items.map(item=><tr key={item.id}><td>{item.name}</td><td>{item.slug}</td><td>{item.status==='active'?'启用':'停用'}</td><td className="whitespace-nowrap">{has(access,'article_categories:update')&&<Button size="icon" variant="ghost" aria-label={`编辑 ${item.name}`} onClick={()=>{setSelected(item);setForm({name:item.name,slug:item.slug,description:item.description,status:item.status});setEditing(true)}}><Pencil size={16}/></Button>}{has(access,'article_categories:delete')&&<Button size="icon" variant="ghost" aria-label={`删除 ${item.name}`} disabled={busy} onClick={()=>remove(item)}><Trash2 size={16}/></Button>}</td></tr>)}</tbody></table>{result.items.length===0&&<p className="p-6 text-center text-sm text-muted-foreground">尚无分类。</p>}</div><div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page<=1} onClick={()=>setPage(page-1)}>上一页</Button><span className="text-sm">第 {page} 页</span><Button variant="outline" disabled={page*50>=result.total} onClick={()=>setPage(page+1)}>下一页</Button></div></>}
    {editing&&<section className="admin-panel max-w-xl"><h2 className="mb-4 font-semibold">{selected?'编辑分类':'新建分类'}</h2><form className="space-y-3" onSubmit={save}><label className="block"><span className="admin-label">名称</span><input className="auth-input" required maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label className="block"><span className="admin-label">Slug</span><input className="auth-input" required maxLength={120} pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/></label><label className="block"><span className="admin-label">描述</span><textarea className="auth-input" maxLength={2000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label><label className="block"><span className="admin-label">状态</span><select className="auth-input" value={form.status} onChange={e=>setForm({...form,status:e.target.value as Category['status']})}><option value="active">启用</option><option value="disabled">停用</option></select></label><div className="flex gap-2"><Button type="submit" disabled={busy}>{busy?'处理中…':'保存分类'}</Button><Button type="button" variant="outline" onClick={()=>setEditing(false)}>取消</Button></div></form></section>}
  </div>
}
