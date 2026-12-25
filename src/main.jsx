import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, ExternalLink, FileSearch, Landmark, RefreshCw, Search } from 'lucide-react';

import './styles.css';

function formatDateTime(value) {
  if (!value) return '待更新';

  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

const emptyInfo = {projectSources:[],policySources:[],projects:[],policies:[],sourceReports:[],lastUpdated:null,lastCheckedAt:null};
function normalizeInfo(info) {
  if (info?.schemaVersion !== 2) throw new Error('旧版数据未核实');
  return {...emptyInfo,...info,
    projects:Array.isArray(info.projects)?info.projects:[],
    policies:Array.isArray(info.policies)?info.policies:[],
    sourceReports:Array.isArray(info.sourceReports)?info.sourceReports:[]
  };
}

function includesText(value, keyword) {
  return String(value || '').toLowerCase().includes(keyword);
}

function App() {
  const [info, setInfo] = useState(emptyInfo);
  const [query, setQuery] = useState('');
  const [loadState, setLoadState] = useState('正在读取真实数据');

  useEffect(() => {
    let active = true;

    fetch(`./data/public-info.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setInfo(normalizeInfo(data));
        setLoadState(data.run ? '已读取采集台账' : '已读取核验台账 · 自动采集待运行');
      })
      .catch(() => {
        if (!active) return;
        setInfo(emptyInfo);
        setLoadState('数据加载失败 · 不展示样例');
      });

    return () => {
      active = false;
    };
  }, []);

  const keyword = query.trim().toLowerCase();
  const projects = useMemo(() => {
    if (!keyword) return info.projects;
    return info.projects.filter((project) => {
      return [
        project.title,
        project.city,
        project.district,
        project.projectType,
        project.ownerUnit,
        project.address,
        project.currentStatus,
        project.summary,
      ].some((field) => includesText(field, keyword));
    });
  }, [info.projects, keyword]);

  const policies = useMemo(() => {
    if (!keyword) return info.policies;
    return info.policies.filter((policy) => {
      return [
        policy.title,
        policy.sourceName,
        policy.issuingBody,
        policy.policyLevel,
        policy.topic,
        policy.summary,
      ].some((field) => includesText(field, keyword));
    });
  }, [info.policies, keyword]);

  return (
    <main className="app">
      <section className="hero">
        <div>
          <p className="eyebrow">Public Notice Registry</p>
          <h1>规划项目公示信息台账</h1>
          <p className="hero-text">
            每日自动抓取公示项目与政策信息，页面仅展示项目基础信息和政策详情，作为后续人工研判前的干净线索池。
          </p>
        </div>
        <div className="status-card">
          <RefreshCw size={24} />
          <span>{loadState}</span>
          <strong>{formatDateTime(info.lastUpdated)}</strong><small>最后内容变化 · 北京时间</small><small>最后检查：{formatDateTime(info.lastCheckedAt)}</small>
        </div>
      </section>

      <section className="summary-grid" aria-label="采集概览">
        <div className="summary-item">
          <span>项目公示源</span>
          <strong>{info.projectSources.length}</strong>
        </div>
        <div className="summary-item">
          <span>政策来源</span>
          <strong>{info.policySources.length}</strong>
        </div>
        <div className="summary-item">
          <span>项目详情</span>
          <strong>{projects.length}</strong>
        </div>
        <div className="summary-item">
          <span>政策详情</span>
          <strong>{policies.length}</strong>
        </div>
      </section>

      <section className="health-panel" aria-label="采集运行状态">
        <h2>采集健康状态</h2>
        {info.run ? <><p>{info.run.limited?'局部测试':'最近一轮'}：成功 {info.run.ok} · 部分成功 {info.run.partial} · 失败 {info.run.failed} · 待排查 {info.run.needsReview}；新增项目 {info.run.newProjects} / 政策 {info.run.newPolicies}，变更 {info.run.changed}；备用核验资料 {info.run.fallbackVerified||0} 条</p>
        {(info.run.failed+info.run.partial+info.run.needsReview)>0&&<p className="health-warning">存在未覆盖来源，不能认定没有新公告。</p>}</> : <p>尚无新版自动采集结果；已核验的记录仍可查看。</p>}
        </section>
      <section className="toolbar" aria-label="信息检索">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索项目、地区、单位、政策主题"
        />
      </section>

      <section className="source-band">
        <SourceList title="项目抓取源" sources={info.projectSources} reports={info.sourceReports} />
        <SourceList title="政策抓取源" sources={info.policySources} reports={info.sourceReports} />
      </section>

      <section className="content-section">
        <div className="section-heading">
          <FileSearch size={20} />
          <h2>项目公示详情</h2>
        </div>
        <div className="card-list">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
          {!projects.length && <EmptyState text="没有匹配的项目公示。" />}
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <Landmark size={20} />
          <h2>政策详情</h2>
        </div>
        <div className="card-list">
          {policies.map((policy) => (
            <PolicyCard key={policy.id} policy={policy} />
          ))}
          {!policies.length && <EmptyState text="没有匹配的政策信息。" />}
        </div>
      </section>
    </main>
  );
}

function SourceList({ title, sources, reports }) {
  return (
    <article className="source-panel">
      <h2>{title}</h2>
      <div className="source-list">
        {sources.map((source) => { const report=reports.find(r=>r.id===source.id);const status={ok:"正常",partial:"部分成功",failed:"失败",needs_review:"待排查"}[report?.status]||"待测试";return (
          <a key={source.id} href={source.url} target="_blank" rel="noreferrer">
            <span>{source.name}</span>
            <small>{source.scope} · {status}{report? " · 解析 "+report.parsed+" 条":""}</small>{report?.errors?.length>0&&<small className="health-warning">{report.errors[0]}</small>}
            <ExternalLink size={15} />
          </a>
        );})}
      </div>
    </article>
  );
}

function ProjectCard({ project }) {
  const fields = [
    ['地区', `${project.city || '待补充'} · ${project.district || '待补充'}`],
    ['类型', project.projectType],
    ['公示日期', project.disclosureDate],
    ['业主单位', project.ownerUnit],
    ['项目地址', project.address],
    ['当前状态', project.currentStatus],
    ['用地属性', project.landUse],
    ['更新范围', project.renewalScope],
    ['公告预算',project.budget],
    ['截止时间',project.deadline],
    ['核验状态',project.verification],
  ];

  return (
    <article className="detail-card">
      <div className="card-topline">
        <span>{project.sourceName}</span>
        <span>{project.currentStatus}</span>
      </div>
      <h3>{project.title}</h3>
      <p>{project.summary}</p>
      <dl className="detail-grid">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || '待补充'}</dd>
          </div>
        ))}
      </dl>
      <DetailRows rows={project.details} /><AttachmentLinks record={project}/>
      <a className="source-link" href={project.sourceUrl} target="_blank" rel="noreferrer">
        打开原文来源
        <ExternalLink size={15} />
      </a>
    </article>
  );
}

function PolicyCard({ policy }) {
  const fields = [
    ['发布日期', policy.publishDate],
    ['发布单位', policy.issuingBody],
    ['政策层级', policy.policyLevel],
    ['主题', policy.topic],
    ['核验状态',policy.verification],
  ];

  return (
    <article className="detail-card policy-card">
      <div className="card-topline">
        <span>{policy.sourceName}</span>
        <span>{policy.policyLevel}</span>
      </div>
      <h3>{policy.title}</h3>
      <p>{policy.summary}</p>
      <dl className="detail-grid">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || '待补充'}</dd>
          </div>
        ))}
      </dl>
      <ul className="point-list">
        {(policy.keyPoints || []).map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <AttachmentLinks record={policy}/><a className="source-link" href={policy.sourceUrl} target="_blank" rel="noreferrer">
        打开政策原文
        <ExternalLink size={15} />
      </a>
    </article>
  );
}

function AttachmentLinks({record}) {
  return record.attachments?.length ? <div className="attachment-list"><strong>原文附件（链接已识别，内容须复核）</strong>{record.attachments.map(a=><a key={a.url} href={a.url} target="_blank" rel="noreferrer">{a.title}</a>)}</div> : null;
}

function DetailRows({ rows = [] }) {
  if (!rows.length) return null;

  return (
    <dl className="row-list">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EmptyState({ text }) {
  return (
    <div className="empty-state">
      <CalendarDays size={22} />
      <span>{text}</span>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
