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
        color: '#d4d4d8',
        font: { family: 'Inter, system-ui, sans-serif', size: 11, weight: '500' },
        usePointStyle: true,
        boxWidth: 8,
        padding: 14,
      },
    },
    tooltip: {
      backgroundColor: 'rgba(10, 10, 12, 0.94)',
      titleColor: '#ffffff',
      bodyColor: '#e4e4e7',
      borderColor: 'rgba(255, 255, 255, 0.22)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      titleFont: { family: 'Inter, system-ui, sans-serif', size: 12, weight: '600' },
      bodyFont: { family: '"JetBrains Mono", monospace', size: 11 },
    },
  },
  scales: {
    x: {
      ticks: { color: '#a1a1aa', font: { family: '"JetBrains Mono", monospace', size: 10 } },
      grid: { color: 'rgba(255, 255, 255, 0.05)' },
    },
    y: {
      ticks: { color: '#a1a1aa', font: { family: '"JetBrains Mono", monospace', size: 10 }, precision: 0 },
      grid: { color: 'rgba(255, 255, 255, 0.07)' },
      beginAtZero: true,
    },
  },
};
