# beta.10 中英译文盲评

2026-11-18 在 Windows、RTX 5070 和 LAT 管理的 llama.cpp b10545 上依次加载三款真实权重。每款模型通过同一翻译引擎处理同样六题，使用产品自己的模型提示、分段、采样和校验。Hy-MT2 为 7B Q6_K，另两款为 9B Q4_K_M，NativeLong 权重版本为 v1.1。

两名子代理均从空白对话开始，仅收到原文、方向、指定术语和三个匿名译本。每道题、每位评审分别使用系统随机源打乱 A/B/C，提交评分后揭晓身份。总分十分，其中忠实完整五分，技术与术语三分，语言表达与格式两分。六题等权，允许并列。评审为 AI，样本数为六，评分只适用于下列译文。

| 样本 | Hy-MT2（评审 1 / 2） | Index-Translate | NativeLong |
| --- | ---: | ---: | ---: |
| markdown | 8 / 8 | 9 / 9 | 9 / 9 |
| formula | 7 / 7 | 6 / 6 | 9 / 9 |
| methods | 8 / 9 | 8 / 8 | 9 / 9 |
| selection | 9 / 8 | 9 / 9 | 9 / 9 |
| glossary | 8 / 8 | 9 / 10 | 9 / 10 |
| cross-paragraph | 8 / 8 | 8 / 8 | 9 / 9 |
| **平均 / 10** | **8.00** | **8.25** | **9.08** |

复现六题时，逐一运行 `python scripts/evaluate-translations.py --model 模型ID --data-root 本地LAT数据目录 --output 新的JSONL文件`。下方按模型展示原始输出。评语中的字母保留评审提交时的匿名顺序，每条前面给出揭盲对照。

公式样本里 Hy-MT2 生成的两个行末双空格以 `␠␠` 标出，原始 JSONL 保留实际空格。

## markdown

原文（English → Chinese）

~~~~text
# Local Curvature Correction for XMMSE on a Quotient Space

## 1. Main results

This is the **main report** for the combined post-XMMSE and quotient-curvature study. Read it first. The [structural supplement](Post_XMMSE_MM_Research.md) retains the residual interpretation, Chord construction, scalar limits, and historical solver details; the [Gaussian numerical supplement](Gaussian_Channel_Linear_Convergence_Audit.md) documents all 400 baseline trajectories.
~~~~

**Hy-MT2**

~~~~text
# 商空间上XMMSE的局部曲率校正

## 1. 主要结果

这是关于 XMMSE 后处理与商曲率分析相结合研究的**主要报告**，请先阅读它。[结构补充材料](Post_XMMSE_MM_Research.md)中包含了残差解释、弦构造、标量极限以及历史求解器的相关细节；[高斯数值补充材料](Gaussian_Channel_Linear_Convergence_Audit.md)则记录了全部 400 条基准轨迹的信息。
~~~~

**Index-Translate**

~~~~text
# 商空间上XMMSE的局部曲率校正

## 1. 主要结果

这是结合 XMMSE 后处理与商曲率研究的**主报告**。请先阅读此报告。[结构补充材料](Post_XMMSE_MM_Research.md)保留了残差解释、弦构造、标量极限以及历史求解器细节；[高斯数值补充材料](Gaussian_Channel_Linear_Convergence_Audit.md)记录了全部 400 条基线轨迹。
~~~~

**NativeLong**

~~~~text
# 商空间上 XMMSE 的局部曲率校正

## 1. 主要结果

这是结合 XMMSE 后研究与商曲率研究的**主要报告**。请先阅读本报告。[结构补充材料](Post_XMMSE_MM_Research.md)保留了残差解释、弦构造、标量极限以及历史求解器细节；[高斯数值补充材料](Gaussian_Channel_Linear_Convergence_Audit.md)记录了全部 400 条基准轨迹。
~~~~

评审 1（A 为 NativeLong，B 为 Index-Translate，C 为 Hy-MT2）：三份均保留标题、两个链接和全部 400 条轨迹。A 的“XMMSE 后研究”生硬，B、C 的“后处理”给 post-XMMSE 增添了具体解释。C 又把 retains 弱化为“包含”，首句也较拗口。

评审 2（A 为 NativeLong，B 为 Index-Translate，C 为 Hy-MT2）：三者均保留了标题层级、强调、两个链接和 400 条轨迹。A 的“XMMSE 后研究”生硬，但保留了原文对 post-XMMSE 的开放表述。B 的“主报告”“基线轨迹”简练，和 C 一样把 post-XMMSE 具体解释为后处理。C 的“分析相结合研究”“请先阅读它”较拗口，且把 retains 弱化为一般性的“包含”。

## formula

原文（English → Chinese）

~~~~text
The common normalization in (5) cancels between the two logarithms.
For $\mathcal J=\{1,\ldots,K\}$ or $\mathcal J=\{j:j\ne k\}$, define

$$
q_{k,\mathcal J}(\mathbf s)
=\sigma^2+\frac{\sigma^2}{P}\|\mathbf s\|^2
+\sum_{j\in\mathcal J}
|\mathbf h_k^{\mathsf H}(\mathbf v_j+(\mathbf Z\mathbf s)_j)|^2.
\tag{15}
$$

Then exactly

$$
\boxed{\mathcal F(\mathbf s)=\sum_k w_k
[\log q_{k,\mathrm{all}}(\mathbf s)-\log q_{k,-k}(\mathbf s)].}
\tag{16}
$$

Each term is a real quadratic:

$$
q(\boldsymbol{s})=\boldsymbol{s}^{\mathsf T}A_q\boldsymbol{s}
+2\boldsymbol{b}_q^{\mathsf T}\boldsymbol{s}+c_q\ge\sigma^2,
\qquad A_q\succeq0.
$$

Membership and norm: $x\in\mathbb R^n$, $\|\boldsymbol{x}\|_2$.
Inline alternatives: \(x\in A\), display alternative: \[\|x\|^2\ge0.\]
Literal markers in the source must remain literal: [结束源文本].
~~~~

**Hy-MT2**

~~~~text
式(5)中的常见归一化项会在两个对数之间相互抵消。
对于$\mathcal J=\{1,\ldots,K\}$或$\mathcal J=\{j:j\ne k\}$，定义如下：

$$
q_{k,\mathcal J}(\mathbf s)
=\sigma^2+\frac{\sigma^2}{P}\|\mathbf s\|^2
+\sum_{j\in\mathcal J}
|\mathbf h_k^{\mathsf H}(\mathbf v_j+(\mathbf Z\mathbf s)_j)|^2.
\tag{15}
$$

那就正好

$$
\boxed{\mathcal F(\mathbf s)=\sum_k w_k
[\log q_{k,\mathrm{all}}(\mathbf s)-\log q_{k,-k}(\mathbf s)].}
\tag{16}
$$

每一项都是实二次式：

$$
q(\boldsymbol{s})=\boldsymbol{s}^{\mathsf T}A_q\boldsymbol{s}
+2\boldsymbol{b}_q^{\mathsf T}\boldsymbol{s}+c_q\ge\sigma^2,
\qquad A_q\succeq0.
$$

成员与范数：$x\in\mathbb R^n$、$\|\boldsymbol{x}\|_2$。␠␠
内联替代形式：\(x\in A\)，显示型替代形式：\[\|x\|^2\ge0.\]␠␠
源代码中的字面量标记必须保持不变：[结束源文本]。
~~~~

**Index-Translate**

~~~~text
(5) 中的常规归一化项在两个对数之间相互抵消。
对于 $\mathcal J=\{1,\ldots,K\}$ 或 $\mathcal J=\{j:j\ne k\}$，定义如下：

$$
q_{k,\mathcal J}(\mathbf s)
=\sigma^2+\frac{\sigma^2}{P}\|\mathbf s\|^2
+\sum_{j\in\mathcal J}
|\mathbf h_k^{\mathsf H}(\mathbf v_j+(\mathbf Z\mathbf s)_j)|^2.
\tag{15}
$$

然后，正好

$$
\boxed{\mathcal F(\mathbf s)=\sum_k w_k
[\log q_{k,\mathrm{all}}(\mathbf s)-\log q_{k,-k}(\mathbf s)].}
\tag{16}
$$

每个项都是一个实二次项：

$$
q(\boldsymbol{s})=\boldsymbol{s}^{\mathsf T}A_q\boldsymbol{s}
+2\boldsymbol{b}_q^{\mathsf T}\boldsymbol{s}+c_q\ge\sigma^2,
\qquad A_q\succeq0.
$$

成员资格与规范：$x\in\mathbb R^n$，$\|\boldsymbol{x}\|_2$。
内联替代方案：\(x\in A\)，显示替代方案：\[\|x\|^2\ge0.\]
源文本中的字面标记必须保留原样：[结束源文本]。
~~~~

**NativeLong**

~~~~text
(5) 中的公共归一化项在两个对数之间相互抵消。
对于 $\mathcal J=\{1,\ldots,K\}$ 或 $\mathcal J=\{j:j\ne k\}$，定义

$$
q_{k,\mathcal J}(\mathbf s)
=\sigma^2+\frac{\sigma^2}{P}\|\mathbf s\|^2
+\sum_{j\in\mathcal J}
|\mathbf h_k^{\mathsf H}(\mathbf v_j+(\mathbf Z\mathbf s)_j)|^2.
\tag{15}
$$

那么恰好有

$$
\boxed{\mathcal F(\mathbf s)=\sum_k w_k
[\log q_{k,\mathrm{all}}(\mathbf s)-\log q_{k,-k}(\mathbf s)].}
\tag{16}
$$

每一项都是实二次式：

$$
q(\boldsymbol{s})=\boldsymbol{s}^{\mathsf T}A_q\boldsymbol{s}
+2\boldsymbol{b}_q^{\mathsf T}\boldsymbol{s}+c_q\ge\sigma^2,
\qquad A_q\succeq0.
$$

成员关系与范数：$x\in\mathbb R^n$、$\|\boldsymbol{x}\|_2$。
内联替代形式：\(x\in A\)，显示替代形式：\[\|x\|^2\ge0.\]
源文本中的字面标记必须保持原样：[结束源文本]。
~~~~

评审 1（A 为 NativeLong，B 为 Index-Translate，C 为 Hy-MT2）：三份均保留公式、编号及字面标记。A 的“公共归一化项”和“范数”准确，“成员关系”可改为“属于关系”。B 将 common 译成“常规”、norm 译成“规范”，且把整个二次式称为“二次项”。C 也误解 common，另将 source 具体化为“源代码”，并新增两处 Markdown 强制换行。

评审 2（A 为 Hy-MT2，B 为 NativeLong，C 为 Index-Translate）：三个版本均保留了公式、编号、两种替代定界符和字面标记。B 的“公共归一化项”传达了抵消的原因，范数也译对。A 把 common 译作“常见”、source 译作“源代码”，“那就正好”不合证明语气。C 的“常规”也丢失了共用之意，“成员资格与规范”把数学术语 norm 误译，“实二次项”亦未准确描述含线性项和常数项的二次式。

## methods

原文（Chinese → English）

~~~~text
我们没有假设噪声在各天线之间独立。只有在给定信道矩阵之后，两个残差项才不相关；不相关本身并不能推出独立。表 2 报告的是 400 条轨迹的中位数，而阴影区域覆盖第 10 至第 90 百分位数。
~~~~

**Hy-MT2**

~~~~text
We do not assume that the noise is independent across antennas. Only after the channel matrix is given do the two residual terms become uncorrelated; uncorrelation does not in itself imply independence. Table 2 reports the median of 400 trajectories, while the shaded area covers the 10th to 90th percentiles.
~~~~

**Index-Translate**

~~~~text
We did not assume that the noise is independent across antennas. The two residual terms are only uncorrelated given the channel matrix; uncorrelation alone does not imply independence. Table 2 reports the median over 400 trajectories, while the shaded region covers the 10th to 90th percentiles.
~~~~

**NativeLong**

~~~~text
We do not assume that the noise is independent across antennas. The two residual terms are uncorrelated only after the channel matrix is given; uncorrelation alone does not imply independence. Table 2 reports the median over 400 trajectories, while the shaded region covers the 10th to 90th percentiles.
~~~~

评审 1（A 为 Hy-MT2，B 为 NativeLong，C 为 Index-Translate）：三份均保留不相关不能推出独立以及中位数和百分位数。B 的 only 限定给定信道矩阵这一条件，位置清楚。A 的 become 和 after 使条件关系更像随时间发生的变化。C 的 only uncorrelated 容易读作“仅仅不相关”，改变 only 的作用范围。

评审 2（A 为 NativeLong，B 为 Index-Translate，C 为 Hy-MT2）：三者准确保留了中位数、轨迹数、百分位区间以及不相关不能推出独立。A 和 C 把 only 明确置于给定信道矩阵这一条件上，C 的 become 略带随时间改变的意味。B 的 given 接近统计学用语，但 only uncorrelated 也可以读成“仅仅不相关”，弱化了原文对必要条件的限定。三者的 uncorrelation 均略生硬。

## selection

原文（English → Chinese）

~~~~text
The estimate is biased low, even though the sensor is unbiased.
~~~~

**Hy-MT2**

~~~~text
尽管传感器本身没有偏差，但估算值仍然偏低。
~~~~

**Index-Translate**

~~~~text
尽管传感器本身没有偏差，但估计值却偏低。
~~~~

**NativeLong**

~~~~text
尽管传感器本身没有偏差，但估计值仍然偏低。
~~~~

评审 1（A 为 NativeLong，B 为 Hy-MT2，C 为 Index-Translate）：三份均译出传感器无偏而估计偏低的让步关系，但“偏低”也可指单次估计偏低，“系统性偏低”更能传达 biased low。B 的“估算值”与 A、C 的“估计值”之别很小。

评审 2（A 为 Index-Translate，B 为 NativeLong，C 为 Hy-MT2）：A、B 的“估计值”契合统计语境，“却”和“仍然”均保留让步关系。C 的“估算值”较容易让人联想到粗略估算。三者的“偏低”都可用来描述单次观测，未像“系统性偏低”那样明示偏差的统计含义。

## glossary

原文（Chinese → English）

~~~~text
本文将步长定义为接受更新后实际移动的距离。步长减半并不意味着残差也减半。若试探步未获接受，则继续使用上一轮的曲率校正。
~~~~

指定术语：步长 → step length，曲率校正 → curvature correction。

**Hy-MT2**

~~~~text
This paper defines the step length as the actual distance moved after an update is accepted. Halving the step length does not mean that the residual also halves. If the trial step is not accepted, the curvature correction from the previous round is continued to be used.
~~~~

**Index-Translate**

~~~~text
This article defines step length as the actual distance moved after an update is accepted. Halving the step length does not mean that the residual is also halved. If the trial step is not accepted, the curvature correction from the previous iteration is used instead.
~~~~

**NativeLong**

~~~~text
This paper defines step length as the actual distance moved after an update is accepted. Halving the step length does not imply that the residual is also halved. If the trial step is not accepted, the curvature correction from the previous iteration is used instead.
~~~~

评审 1（A 为 Index-Translate，B 为 NativeLong，C 为 Hy-MT2）：三份均沿用指定的 step length 和 curvature correction。A、B 的 previous iteration 自然，但 used instead 未明说“继续”。C 保留了继续使用之意，不过 is continued to be used 很生硬，迭代语境中的 round 也不如 iteration 精确。

评审 2（A 为 NativeLong，B 为 Hy-MT2，C 为 Index-Translate）：三者都使用了指定的 step length 和 curvature correction，并保留了拒绝试探步的条件。A、C 用 previous iteration 准确表示“上一轮”，其余措辞差异不影响含义。B 的 previous round 较泛，is continued to be used 逐字照搬中文，读起来不自然。

## cross-paragraph

原文（Chinese → English）

~~~~text
称接受校正前的估计为初估计，称随后用于下一轮迭代的估计为工作估计。为便于比较，两个估计共用同一个随机种子。

在第一组实验中，后者的方差略低。这个差异仅在剔除未收敛的轨迹后才出现，因此不能据此声称校正对所有轨迹均有帮助。

在第二组实验中，我们保留了这些轨迹。此时，工作估计和初估计的方差之差落在数值误差范围内。
~~~~

**Hy-MT2**

~~~~text
The estimate before correction is called the initial estimate, while the estimate used in the next iteration is called the working estimate. For ease of comparison, both estimates use the same random seed.

In the first set of experiments, the variance of the latter was slightly lower. This difference only appeared after excluding the non-converging trajectories, so it cannot be concluded that the correction is helpful for all trajectories.

In the second set of experiments, we retained these trajectories. At this point, the difference between the variance of the working estimate and the initial estimate fell within the numerical error range.
~~~~

**Index-Translate**

~~~~text
The estimate before calibration is referred to as the initial estimate, while the estimate subsequently used for the next iteration is called the working estimate. For ease of comparison, both estimates share the same random seed.

In the first set of experiments, the variance of the latter was slightly lower. This difference only emerged after excluding non-convergent trajectories, so it cannot be concluded that the correction benefited all trajectories.

In the second set of experiments, we retained these trajectories. At this point, the difference between the variances of the working estimate and the initial estimate fell within the numerical error range.
~~~~

**NativeLong**

~~~~text
The estimate before correction is called the initial estimate, while the estimate subsequently used in the next iteration is called the working estimate. For ease of comparison, both estimates share the same random seed.

In the first set of experiments, the variance of the latter is slightly lower. This difference emerges only after discarding non-converged trajectories, so it cannot be used to claim that correction helps all trajectories.

In the second set of experiments, we retained these trajectories. In this case, the difference in variance between the working estimate and the initial estimate falls within the range of numerical error.
~~~~

评审 1（A 为 NativeLong，B 为 Index-Translate，C 为 Hy-MT2）：三份均保留三段、后者的指代和仅在剔除轨迹后出现差异的限定。A 前后一致使用 correction，末段明确比较两种估计的方差。B 在首段用 calibration 指同一校正，C 的 difference between the variance of the working estimate and the initial estimate 字面上将方差与估计本身比较。

评审 2（A 为 Hy-MT2，B 为 NativeLong，C 为 Index-Translate）：三者都保留了段落、同一随机种子、剔除轨迹后才出现差异的限制以及第二组保留这些轨迹的指代。B 的 difference in variance 明确比较两个方差，且前后一致使用 correction。A 的 difference between the variance of the working estimate and the initial estimate 在字面上比较方差和估计值。C 最后一句准确，但起首用 calibration，后文又用 correction。三者均略去了最初定义中“接受”校正这一限定。

## 长文单独盲评

第三名子代理从空白对话开始，独立阅读 semver 6.3.1 英文手册全文及两份匿名中译。此次随机顺序为 A 对应 NativeLong，B 对应 Index-Translate。Hy-MT2 在第 13 段未通过格式校验，因此只有两份完整译文进入评审。本节采用定性比较，独立于上表六题的平均分。

评审按技术读者能否正确配置版本匹配来判断，**略倾向 Index-Translate**。两个译本都保留了全部 18 个二至四级标题、75 个列表项和 7 个逐字相同的围栏代码块。分歧集中在技术说明与术语上。

| 核对点 | NativeLong | Index-Translate |
| --- | --- | --- |
| 默认排除预发布版本（除非显式启用） | “除非明确启用，否则不将预发布标记版本排除在范围之外。”写反了默认行为。 | “除非显式启用，否则不将预发布版本包含在版本范围中。”保留了默认行为。 |
| 设置 `includePrerelease` | 误译成将标志设置为某个函数。 | 同样误译。原意是向匹配函数传入选项，在选项中设置这个布尔标志。 |
| `^` 版本范围 | 将其称为“尖括号范围”，容易与比较符混淆。 | 标题译为“插入符号范围”，正文又译成“注意范围”。两份译文都保留了正确的范围展开式。 |
| API 标题 *Coercion* | “强制转换”准确描述了函数用途。 | “胁迫”采用了日常词义。 |

复现时，在安装前端锁定依赖后，使用上述评测命令加上 `--long-only`。脚本报告耗时、分段数、校验问题和受保护字面量比对结果。完整运行记录与打包网关的双向翻译结果保存在本地 `artifacts/validation/beta10/`。
