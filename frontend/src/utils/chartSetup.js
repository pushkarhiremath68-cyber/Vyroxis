import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

export const trendChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  plugins: {
    legend: {
      labels: {
        color: '#cbd5e1',
        font: { family: 'Inter, system-ui, sans-serif', size: 12 },
        boxWidth: 12,
        padding: 16,
      },
    },
    tooltip: {
      backgroundColor: 'rgba(0, 0, 0, 0.9)',
      titleColor: '#f4f4f5',
      bodyColor: '#d4d4d8',
      borderColor: 'rgba(255, 255, 255, 0.2)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 6,
    },
  },
  scales: {
    x: {
      ticks: { color: '#a1a1aa', font: { family: '"JetBrains Mono", monospace', size: 11 } },
      grid: { color: 'rgba(255, 255, 255, 0.06)' },
    },
    y: {
      ticks: { color: '#a1a1aa', font: { family: '"JetBrains Mono", monospace', size: 11 }, precision: 0 },
      grid: { color: 'rgba(255, 255, 255, 0.06)' },
      beginAtZero: true,
    },
  },
};
