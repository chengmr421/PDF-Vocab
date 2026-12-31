// Reviewed branches supplement missing headwords and irregular stems.
// Each line gives the parent (or a new root) followed by its direct children.
const branches = `
apply/v/申请、应用 applicant/n/申请人 application/n/申请、应用 applicable/adj/适用的
applicable applicability/n/适用性 inapplicable/adj/不适用的
decide/v/决定 decision/n/决定 decisive/adj/决定性的、果断的
decisive decisively/adv/果断地 indecisive/adj/犹豫不决的 decisiveness/n/果断
decision indecision/n/犹豫不决
derive/v/源于、推导出 derivation/n/派生、推导 derivative/n/派生词、衍生物
help/v/帮助 helper/n/帮手 helpful/adj/有帮助的 helpless/adj/无助的
helpful helpfully/adv/有帮助地 helpfulness/n/乐于助人 unhelpful/adj/无帮助的
helpless helplessly/adv/无助地 helplessness/n/无助
create/v/创造 creation/n/创造、作品 creative/adj/有创造力的 creator/n/创造者
creative creativity/n/创造力 creatively/adv/有创意地
succeed/v/成功 success/n/成功
success successful/adj/成功的
successful successfully/adv/成功地 unsuccessful/adj/未成功的
unsuccessful unsuccessfully/adv/不成功地
produce/v/生产、产生 product/n/产品、产物 production/n/生产、制作 producer/n/生产者 productive/adj/富有成效的 reproduce/v/繁殖、复制
productive productivity/n/生产力 productively/adv/富有成效地 unproductive/adj/低效的
reproduce reproduction/n/繁殖、复制品
act/v/行动、表演 action/n/行动 active/adj/积极的、活跃的 actor/n/演员 react/v/反应
react reaction/n/反应
active actively/adv/积极地 activity/n/活动 activate/v/激活 inactive/adj/不活跃的
activate activation/n/激活
forest/n/森林 forestry/n/林业 deforest/v/砍伐森林
deforest deforestation/n/毁林
viable/adj/可行的 viability/n/可行性
happy/adj/快乐的 happiness/n/快乐 happily/adv/快乐地 unhappy/adj/不快乐的
unhappy unhappiness/n/不快乐
possible/adj/可能的 possibility/n/可能性 possibly/adv/可能地、也许 impossible/adj/不可能的
impossible impossibility/n/不可能的事 impossibly/adv/令人难以置信地
read/v/阅读 reader/n/读者 readable/adj/易读的 reread/v/重读
readable readability/n/可读性 unreadable/adj/难以阅读的
write/v/写作 writer/n/作者 rewrite/v/重写
study/v/学习、研究 student/n/学生 studious/adj/勤奋好学的
educate/v/教育 education/n/教育 educator/n/教育工作者
education educational/adj/教育的、有教育意义的
learn/v/学习 learner/n/学习者 relearn/v/重新学习
important/adj/重要的 importance/n/重要性 importantly/adv/重要地 unimportant/adj/不重要的
develop/v/发展、开发 development/n/发展、开发 developer/n/开发者
development developmental/adj/发展的
improve/v/改善 improvement/n/改进
understand/v/理解 understandable/adj/可以理解的 misunderstand/v/误解
know/v/知道 knowledge/n/知识 unknown/adj/未知的
knowledge knowledgeable/adj/知识渊博的
differ/v/不同 difference/n/差异 different/adj/不同的
different differently/adv/不同地
analyze/v/分析 analysis/n/分析 analyst/n/分析师 analytical/adj/分析的
explain/v/解释 explanation/n/解释 explanatory/adj/解释性的
describe/v/描述 description/n/描述 descriptive/adj/描述性的
inform/v/告知 information/n/信息 informative/adj/提供有用信息的
use/v/使用 user/n/使用者 useful/adj/有用的 useless/adj/无用的 usable/adj/可使用的 reuse/v/再次使用
useful usefulness/n/用处 usefully/adv/有用地
able/adj/能够的 ability/n/能力 unable/adj/不能的 enable/v/使能够
ability inability/n/无能为力
care/v/关心、照料 careful/adj/小心的 careless/adj/粗心的
careful carefully/adv/仔细地 carefulness/n/小心
careless carelessly/adv/粗心地 carelessness/n/粗心
science/n/科学 scientist/n/科学家 scientific/adj/科学的
scientific scientifically/adv/科学地
nature/n/自然、本性 natural/adj/自然的
natural naturally/adv/自然地 unnatural/adj/不自然的
protect/v/保护 protection/n/保护 protective/adj/保护的 protector/n/保护者
environment/n/环境 environmental/adj/环境的 environmentalist/n/环保人士
environmental environmentally/adv/在环境方面
economy/n/经济 economic/adj/经济的 economical/adj/节约的 economist/n/经济学家
base/n/基础、底部 basic/adj/基本的 basis/n/基础、根据
basic basically/adv/基本上
edit/v/编辑、校订 editor/n/编辑 edition/n/版本
editor editorial/adj/编辑的
paint/v/绘画、刷漆 painter/n/画家、油漆工
form/v/形成、构成 formation/n/形成、结构
work/v/工作、起作用 worker/n/工人、工作者 workable/adj/可行的 rework/v/返工
think/v/思考、认为 thinker/n/思想家 rethink/v/重新考虑
play/v/玩、演奏 player/n/选手、演奏者 playful/adj/爱玩的 replay/v/重放
playful playfully/adv/开玩笑地 playfulness/n/顽皮
teach/v/教、教授 teacher/n/教师 teachable/adj/可教的
friend/n/朋友 friendly/adj/友好的 friendship/n/友谊 befriend/v/与……交朋友
friendly friendliness/n/友好 unfriendly/adj/不友好的
love/v/爱 lover/n/爱好者、恋人 lovely/adj/可爱的 lovable/adj/讨人喜爱的
interest/n/兴趣、利益 interestingly/adv/有趣的是
mean/v/意味着 meaningful/adj/有意义的 meaningless/adj/无意义的
strong/adj/强壮的、强烈的 strength/n/力量、长处 strongly/adv/强烈地
strength strengthen/v/加强
weak/adj/虚弱的 weakness/n/弱点、虚弱 weaken/v/削弱 weakly/adv/虚弱地
choose/v/选择 choice/n/选择、选项 choosy/adj/挑剔的
conclude/v/得出结论、结束 conclusion/n/结论、结束 conclusive/adj/决定性的
comprehend/v/理解 comprehension/n/理解力 comprehensible/adj/可理解的
comprehensible incomprehensible/adj/难以理解的
beauty/n/美、美人 beautiful/adj/美丽的 beautify/v/美化
beautiful beautifully/adv/优美地
believe/v/相信 belief/n/信念 believable/adj/可信的
believable unbelievable/adj/难以置信的
employ/v/雇用、使用 employer/n/雇主 employee/n/雇员 employment/n/就业、雇用
employment unemployment/n/失业
predict/v/预测 prediction/n/预测 predictable/adj/可预测的
predictable unpredictable/adj/不可预测的 predictably/adv/可预见地
unpredictable unpredictably/adv/不可预测地
explore/v/探索 explorer/n/探索者 exploration/n/探索 exploratory/adj/探索性的
discover/v/发现 discovery/n/发现 discoverer/n/发现者
determine/v/确定、决定 determination/n/决心、确定 determinant/n/决定因素
vary/v/变化、不同 variety/n/多样性、种类 various/adj/各种各样的 variation/n/变化 variable/adj/可变的
compete/v/竞争 competition/n/竞争、比赛 competitor/n/竞争者 competitive/adj/有竞争力的
competitive competitiveness/n/竞争力 competitively/adv/有竞争力地
connect/v/连接 connection/n/联系、连接 disconnect/v/断开 connector/n/连接器
express/v/表达 expression/n/表达、表情 expressive/adj/富有表现力的
achieve/v/实现、达到 achievement/n/成就 achievable/adj/可实现的
organize/v/组织、整理 organization/n/组织、机构 organizer/n/组织者 reorganize/v/重新组织
organization organizational/adj/组织的
communicate/v/交流、传达 communication/n/交流、通信 communicative/adj/健谈的、交际的
`;

export function seedRows() {
  const rows = [];
  for (const line of branches.trim().split('\n')) {
    const [base,...children] = line.trim().split(' ');
    const [root,pos,gloss] = base.split('/');
    if (pos) rows.push([root,'',pos,gloss]);
    for (const child of children) {
      const [word,p,meaning] = child.split('/');
      rows.push([word,root,p,meaning]);
    }
  }
  return rows;
}
