import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend
);

export const baseChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      labels: {
        color: '#94a3b8',
        font: { family: 'Inter, system-ui, sans-serif', size: 11, weight: '500' },
        usePointStyle: true,
        boxWidth: 8,
        padding: 14,
      },
    },
    tooltip: {
      backgroundColor: 'rgba(10, 18, 34, 0.96)',
      titleColor: '#f8fafc',
      bodyColor: '#cbd5e1',
      borderColor: 'rgba(56, 189, 248, 0.3)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      titleFont: { family: 'Inter, system-ui, sans-serif', size: 12, weight: '600' },
      bodyFont: { family: '"JetBrains Mono", monospace', size: 11 },
    },
  },
  scales: {
    x: {
      ticks: { color: '#64748b', font: { family: '"JetBrains Mono", monospace', size: 10 } },
      grid: { color: 'rgba(148, 163, 184, 0.06)' },
    },
    y: {
      ticks: { color: '#64748b', font: { family: '"JetBrains Mono", monospace', size: 10 }, precision: 0 },
      grid: { color: 'rgba(148, 163, 184, 0.08)' },
      beginAtZero: true,
    },
  },
};
