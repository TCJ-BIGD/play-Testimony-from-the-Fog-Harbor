(function () {
  if (typeof echarts === 'undefined') return;

  var style = getComputedStyle(document.documentElement);
  var accent = style.getPropertyValue('--accent').trim();
  var accent2 = style.getPropertyValue('--accent2').trim();
  var danger = style.getPropertyValue('--danger').trim();
  var ink = style.getPropertyValue('--ink').trim();
  var muted = style.getPropertyValue('--muted').trim();
  var rule = style.getPropertyValue('--rule').trim();
  var bg2 = style.getPropertyValue('--bg2').trim();
  var bg = style.getPropertyValue('--bg').trim();

  var tooltipStyle = {
    backgroundColor: bg2,
    borderColor: rule,
    borderWidth: 1,
    textStyle: { color: ink, fontSize: 12 },
    appendToBody: true
  };

  // ---------- Score bars ----------
  var scoreEl = document.getElementById('chart-scores');
  if (scoreEl) {
    var scores = [
      { name: '氛围与美术', value: 8.5 },
      { name: '剧本文本', value: 8.0 },
      { name: '核心玩法', value: 6.5 },
      { name: '剧情指引', value: 6.0 },
      { name: 'AI 表现', value: 6.5 },
      { name: '当前可交付性', value: 5.5 }
    ];
    var scoreChart = echarts.init(scoreEl, null, { renderer: 'svg' });
    scoreChart.setOption({
      animation: false,
      grid: { left: 112, right: 48, top: 12, bottom: 24 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: tooltipStyle.backgroundColor,
        borderColor: tooltipStyle.borderColor,
        borderWidth: tooltipStyle.borderWidth,
        textStyle: tooltipStyle.textStyle,
        appendToBody: true,
        formatter: function (params) {
          var p = params[0];
          return p.name + '<br><strong>' + p.value + ' / 10</strong>';
        }
      },
      xAxis: {
        type: 'value',
        min: 0,
        max: 10,
        axisLine: { lineStyle: { color: rule } },
        axisTick: { show: false },
        axisLabel: { color: muted, fontSize: 10, fontFamily: 'DM Mono, monospace' },
        splitLine: { lineStyle: { color: rule, type: 'dashed' } },
        splitNumber: 5
      },
      yAxis: {
        type: 'category',
        data: scores.map(function (d) { return d.name; }).reverse(),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: ink, fontSize: 12 }
      },
      series: [{
        type: 'bar',
        data: scores.map(function (d) { return d.value; }).reverse(),
        barWidth: 12,
        itemStyle: {
          borderRadius: [0, 4, 4, 0],
          color: function (p) {
            if (p.value >= 8) return accent;
            if (p.value >= 6) return accent2;
            return danger;
          }
        },
        label: {
          show: true,
          position: 'right',
          color: ink,
          fontSize: 11,
          fontFamily: 'DM Mono, monospace',
          formatter: '{c}'
        },
        emphasis: { itemStyle: { opacity: 0.85 } }
      }]
    });
    window.addEventListener('resize', function () { scoreChart.resize(); });
  }

  // ---------- Issue distribution ----------
  var issueEl = document.getElementById('chart-issues');
  if (issueEl) {
    var issueChart = echarts.init(issueEl, null, { renderer: 'svg' });
    issueChart.setOption({
      animation: false,
      tooltip: {
        trigger: 'item',
        backgroundColor: tooltipStyle.backgroundColor,
        borderColor: tooltipStyle.borderColor,
        borderWidth: tooltipStyle.borderWidth,
        textStyle: tooltipStyle.textStyle,
        appendToBody: true,
        formatter: '{b}<br>{c} 项 · {d}%'
      },
      title: {
        text: '14',
        subtext: '问题项',
        left: 'center',
        top: '31%',
        textAlign: 'center',
        textStyle: {
          color: ink,
          fontSize: 34,
          fontFamily: 'Crimson Pro, serif',
          fontWeight: 400
        },
        subtextStyle: {
          color: muted,
          fontSize: 10,
          fontFamily: 'DM Mono, monospace'
        }
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: muted, fontSize: 11 },
        icon: 'rect'
      },
      series: [{
        type: 'pie',
        radius: ['50%', '74%'],
        center: ['50%', '43%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderColor: bg,
          borderWidth: 3
        },
        label: { show: false },
        labelLine: { show: false },
        data: [
          { value: 2, name: 'P0 · 阻断（2）', itemStyle: { color: danger } },
          { value: 4, name: 'P1 · 核心（4）', itemStyle: { color: accent } },
          { value: 8, name: 'P2 · 打磨（8）', itemStyle: { color: accent2 } }
        ]
      }]
    });
    window.addEventListener('resize', function () { issueChart.resize(); });
  }
})();
