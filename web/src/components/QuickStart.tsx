import React from "react";

export function QuickStart({ openScopeMenu }: { openScopeMenu: () => void }) {
  return (
    <section className="wl-quick-start" aria-label="快速上手">
      <div className="wl-quick-start__intro">
        <div>
          <h2>从一个作用域开始</h2>
          <p>搜索作用域别名、集群名或命名空间，确认目标环境后，点击行末的「应用」。</p>
        </div>
        <button type="button" onClick={openScopeMenu}>选择作用域 →</button>
        <svg aria-hidden="true" viewBox="0 0 320 180" fill="none" strokeLinejoin="round">
          <defs>
            <pattern id="scope-grid" width="64" height="32" patternUnits="userSpaceOnUse">
              <path d="M0 16 32 0l32 16-32 16z" stroke="#87cbff" opacity=".18" />
            </pattern>
            <g id="scope-cube" stroke="#aff7ff" strokeWidth="1.2">
              <path d="m0-22 38 19v42L0 58l-38-19V-3Z" fill="#1363a8" />
              <path d="M0 16 38-3v42L0 58Z" fill="#0c385f" />
              <path d="M0-22 38-3 0 16-38-3Z" fill="#22aabd" />
              <path d="m-28 14 16 8m-16 0 10 5" strokeWidth="3" />
            </g>
          </defs>
          <path fill="url(#scope-grid)" d="M0 0h320v180H0z" />
          <path d="m8 128 152-76 136 68m-44-84L56 134l72 36 176-88" stroke="#5fe8ec" />
          <use href="#scope-cube" transform="translate(160 44)" />
          <use href="#scope-cube" transform="translate(108 96) scale(.86)" />
          <use href="#scope-cube" transform="translate(210 106) scale(.86)" />
        </svg>
      </div>

      <h3>认识工作台</h3>
      <dl className="wl-quick-start__areas">
        <div>
          <dt>左侧资源面板</dt>
          <dd>按资源类型切换视图。看应用副本选 Deployments，看运行实例选 Pods。</dd>
        </div>
        <div>
          <dt>资源列表区</dt>
          <dd>按名称筛选资源。点击带下划线的异常提示，将异常项排到最前。</dd>
        </div>
        <div>
          <dt>行末三点菜单 ⋮</dt>
          <dd>打开当前资源的操作菜单。Pod 可查看日志，有相应权限时还可打开 Shell。</dd>
        </div>
        <div>
          <dt>右侧 Describe 面板</dt>
          <dd>点击资源名称查看详情。打开 Pod 时，先看事件与容器时间线，再看容器状态。</dd>
        </div>
        <div>
          <dt>资源联动导航</dt>
          <dd>点击关联资源按钮定位目标，再点名称查看详情。关闭详情后，用列表上方的返回按钮回到原位置。</dd>
        </div>
        <div>
          <dt>底部工作区</dt>
          <dd>日志、Shell 和 YAML 在独立标签中打开。切换标签即可对照多个实例的输出。</dd>
        </div>
      </dl>

      <h3>常用操作与排障</h3>
      <dl className="wl-quick-start__tasks">
        <div>
          <dt>查看服务日志</dt>
          <dd>在 Pods 中搜索服务名，找到目标实例，点击「⋮ → Logs」，选择应用容器，在底部查看日志。</dd>
        </div>
        <div>
          <dt>确认服务启动状态</dt>
          <dd>查看 Deployments 的 Pods 列。比如 2/3 表示期望 3 个副本，已有 2 个就绪。点击名称，再点「查看所属 Pods」找出未就绪实例。</dd>
        </div>
        <div>
          <dt>Pod 一直 Pending</dt>
          <dd>点击 Pod 名称查看 FailedScheduling。若提示卷未绑定，点击推荐的 PVC，再点列表中的名称查看绑定事件。</dd>
        </div>
        <div>
          <dt>容器反复重启</dt>
          <dd>在 Pods 中查看 Restarts。点击 Pod 名称，核对最近退出原因和退出码，再看「上次实例日志」中退出前的报错。</dd>
        </div>
        <div>
          <dt>服务无法访问</dt>
          <dd>从 Ingress 详情跳转到异常规则对应的 Service，检查端点是否就绪。若有未就绪的 Pod，点击其名称定位实例并查看日志。</dd>
        </div>
      </dl>
      <p className="wl-quick-start__footer">
        查看目标环境的资源，先
        <button type="button" onClick={openScopeMenu}>选择作用域</button>
      </p>
    </section>
  );
}
