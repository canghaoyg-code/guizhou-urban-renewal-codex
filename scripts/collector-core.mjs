import { createHash } from 'node:crypto';
const terms = /urban renewal|old residential|urban village|smart parking|城市更新|老旧小区|老旧街区|老旧厂区|城中村|棚户区|危旧房|背街小巷|完整社区|地下管网|排水防涝|城市体检|片区更新|历史街区|公共停车|停车设施|存量房|存量资产|老旧厂房|低效用地|旧城改造|既有建筑|物业服务|一圈两场三改/i;
const projectTerms = /project|construction|renovation|招标|采购|中标|成交|招募|预重整|公示|公告|规划|征收|划拨|改造|建设|项目|施工|设计|运营|维护/i;
const policyTerms = /policy|regulation|plan|政策|通知|办法|意见|方案|规划|措施|条例|规则|会议|报告|实施|发布|支持|推进/i;
const locale = /Guizhou|Guiyang|贵州|贵阳|贵安|遵义|安顺|毕节|六盘水|铜仁|黔东南|黔南|黔西南|云岩|南明|花溪|乌当|白云|观山湖|开阳|息烽|修文|清镇/i;
const detailPattern = /(?:\/\d{6}\/|\/\d{4}[-/]\d{2}\/|[?&](?:id|infoid|articleid|noticeid)=|\/t\d{8}_|\/c_\d+|\/\d{10,}\.html)/i;
const attachmentPattern = /\.(?:pdf|docx?|xlsx?|zip|rar)(?:$|[?#])/i;
const attr = (tag, key) => tag.match(new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'))?.slice(1).find(v => v != null) || '';
export function clean(v) {
  return String(v || '').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .replace(/<\/(?:p|li|div|tr|h[1-6])>|<br\s*\/?\s*>/gi,'\n').replace(/<[^>]+>/g,' ')
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
  .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/[\u200b\u3000]/g,' ')
  .replace(/[\t ]+/g,' ').replace(/ *\n */g,'\n').trim();
}
export function canonical(href,base) {
  try {const u = new URL(href,base); if(!/^https?:$/.test(u.protocol))return null; u.hash=''; for(const k of [...u.searchParams.keys()]) if(/^utm_|^(?:from|source|spm)$/i.test(k))u.searchParams.delete(k); return u.href;} catch{return null;}
}
function sameHost(a,b){try{return new URL(a).hostname===new URL(b).hostname;}catch{return false;}}
export function links(html,base) {
  const rows=[];
  for(const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
    const url=canonical(attr(m[1],'href'),base); const title=clean(attr(m[1],'title')||m[2]).replace(/\s+/g,' ');
    if(url && title)rows.push({url,title});
  }
  return [...new Map(rows.map(x=>[x.url,x])).values()];
}
export function listCandidates(html,base,source) {
  return links(html,base).filter(x=>sameHost(x.url,base) && !attachmentPattern.test(x.url) && x.title.length>=8 &&
  (detailPattern.test(x.url) || terms.test(x.title)) &&
  (!source.national || locale.test(x.title)) && !/网站地图|联系我们|信息公开指南|网站年报|领导简介/.test(x.title));
}
export function priority(link) {return (terms.test(link.title)?100:0)+(policyTerms.test(link.title)?25:0)+(projectTerms.test(link.title)?10:0);}
export function listPages(html,base) {
  return links(html,base).filter(x=>sameHost(x.url,base)&&/^(下一页|下页|\d{1,2}|更多[>»]?)$/.test(x.title)&&/index(?:_\d+)?\.html|[?&]page(?:no|num)?=/i.test(x.url));
}
function dateStr(s){
  const m=String(s||'').match(/(20\d{2})[年\-/.]?(\d{2}|\d{1,2})[月\-/.]?(\d{2}|\d{1,2})日?/);
  if(!m)return null; const iso=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'); const d=new Date(iso+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===iso?iso:null;
}
function publicationDate(html,url) {
  for(const m of html.matchAll(/<meta\b([^>]+)>/gi)){
    const k=attr(m[1],'name')||attr(m[1],'property');
    if(/publishdate|publish_date|pubdate|published_time|article:published_time|dc.date|created/i.test(k)){const d=dateStr(attr(m[1],'content'));if(d)return d;}
  }
  const txt=clean(html);
  const m=txt.match(/(?:发布时间|发布日期|发表时间|发布于|公开日期|公开时间|日期|Updated)\s*[:：]?\s*(20\d{2}[年\-/.]\d{1,2}[月\-/.]\d{1,2})/i);
  if(m)return dateStr(m[1]);
  const p=url.match(/\/t(20\d{6})_/);return p?dateStr(p[1]):null;
}
function bodyText(html) {
  const blocks=[...html.matchAll(/<(?:article|div|section)\b[^>]*(?:id|class)=["'][^"']*(?:TRS_Editor|article-content|article_content|articleContent|contentText|content-text|detail-content|detail_content|v_news_content|article-body|news-content)[^"']*["'][^>]*>([\s\S]*?)(?=<\/(?:article|section)>|<div\b[^>]*(?:class|id)=["'][^"']*(?:footer|share|related|editor|print|bottom)|<\/body>)/gi)].map(m=>clean(m[1]));
  const p=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>clean(m[1])).filter(x=>x.length>=12);
  return (blocks.sort((a,b)=>b.length-a.length)[0]||p.join('\n')).slice(0,24000);
}
function field(text,labels) {
  for(const label of labels){const m=text.match(new RegExp('(?:^|[\\n；。])\\s*'+label+'\\s*[:：]\\s*([^\\n；。]{2,160})','m'));if(m)return m[1].trim();}
  return null;
}
function kind(title,body,source) {
  const all=title+' '+body;if(!terms.test(all))return null;
  if(source.national&&!locale.test(all))return null;
  if(projectTerms.test(title)&&/招标|采购|中标|成交|招募|预重整|公示|征收|划拨/.test(title))return 'project';
  if(policyTerms.test(title))return 'policy';
  if(projectTerms.test(title))return 'project';
  return null;
}
export function parseDetail(html,link,source,now) {
  const title=clean(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||link.title).replace(/\s+/g,' ');
  const body=bodyText(html); if(body.length<60)return {error:'详情正文不足或动态页面'};
  const category=kind(title,body,source); if(!category)return {irrelevant:true};
  const date=publicationDate(html,link.url);
  const attachments=links(html,link.url).filter(x=>attachmentPattern.test(x.url)).slice(0,40);
  const common={id:category+'-'+createHash('sha256').update(link.url).digest('hex').slice(0,16),title,sourceName:source.name,sourceUrl:link.url,sourceId:source.id,firstSeenAt:now,lastVerifiedAt:now,verification:'正文已解析',attachments,bodyExcerpt:body.slice(0,1000),summary:body.match(/[^。\n]*?(?:城市更新|老旧小区|城中村|停车设施|片区更新|物业服务)[^。\n]*[。]?/)?.[0]?.slice(0,300)||body.slice(0,230)};
  const tags=body.match(terms)?.[0]||title.match(terms)?.[0]||'城市更新相关';
  if(category==='policy')return {category,record:{...common,publishDate:date,issuingBody:field(body,['发布单位','发文机关','发布部门','制定机关']),policyLevel:source.level||'待核实',topic:tags,keyPoints:body.split(/[\n。]/).map(s=>s.trim()).filter(s=>terms.test(s)&&s.length>18).slice(0,5).map(s=>s.slice(0,300))}};
  return {category,record:{...common,disclosureDate:date,city:locale.exec(title+' '+body)?.[0]||null,district:/(云岩|南明|花溪|乌当|白云|观山湖|红花岗|七星关|西秀)区/.exec(title+' '+body)?.[0]||null,projectType:tags,ownerUnit:field(body,['采购人','招标人','建设单位','项目业主','实施单位']),address:field(body,['建设地点','项目地点','项目地址','建设地址']),currentStatus:title.match(/中标|成交|招标|采购|批前公示|公示|征收|划拨/)?.[0]||'待核实',landUse:field(body,['用地性质','土地用途']),renewalScope:field(body,['建设内容','项目概况','采购需求','建设规模']),budget:field(body,['预算金额','项目预算','最高限价','总投资','项目投资']),deadline:field(body,['投标截止时间','提交投标文件截止时间','响应文件提交截止时间','报名截止时间','截止时间']),details:[]}};
}
export function mergeRecords(previous,incoming) {
  const records=new Map(previous.map(r=>[canonical(r.sourceUrl)||r.id,r])); let added=0,changed=0;
  for(const r of incoming){ const key=canonical(r.sourceUrl)||r.id;const prior=records.get(key);
    if(!prior){records.set(key,r);added++;continue;}
    const next={...prior,...Object.fromEntries(Object.entries(r).filter(([k,v])=>v!==null&&v!==undefined&&v!=='')),firstSeenAt:prior.firstSeenAt||r.firstSeenAt,id:prior.id};
    const stable=o=>JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k])=>!['lastVerifiedAt','firstSeenAt'].includes(k)).sort(([a],[b])=>a.localeCompare(b))));
    if(stable(prior)!==stable(next))changed++; records.set(key,next);
  }
  const rows=[...records.values()].sort((a,b)=>String(b.publishDate||b.disclosureDate||'').localeCompare(String(a.publishDate||a.disclosureDate||'')));
  return {rows,added,changed};
}
