import{j as t}from"./vendor-B2HoTYdy.js";import{q as a,u as o,F as l}from"./index-ZznCGjGF.js";import{C as m}from"./circle-x-tOWoQoVh.js";import{C as x}from"./circle-check-Dsh0S0Wx.js";/**
 * @license lucide-react v0.525.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const d=[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["line",{x1:"9",x2:"15",y1:"15",y2:"9",key:"1dfufj"}]],p=a("circle-slash",d),u={Active:[x,"text-emerald-600"],Disabled:[p,"text-zinc-400"],"Used up":[m,"text-zinc-400"],Expired:[l,"text-zinc-400"]};function j({disabled:s,ended:c}){const{t:i}=o(),e=Number(s)>0?"Disabled":c??"Active",[n,r]=u[e];return t.jsxs("span",{className:"inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700",children:[t.jsx(n,{className:`size-3.5 shrink-0 ${r}`,"aria-hidden":!0}),i(e)]})}export{j as A};
