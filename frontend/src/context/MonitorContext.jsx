import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const MonitorContext = createContext(null);

export function MonitorProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const { addToast } = useToast();
  const [monitorStatus, setMonitorStatus] = useState({
    running: false,
    mode: 'DEMO DATA',
    interval_seconds: 2.5,
    events_generated_session: 0,
    last_event_at: null,
  });
  const [scapyInfo, setScapyInfo] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  const bumpVersion = useCallback(() => setDataVersion((v) => v + 1), []);

  const refreshStatus = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const { data } = await api.get('/monitor/status');
      setMonitorStatus(data.demo_monitor);
      setScapyInfo(data.scapy);
    } catch {
      // Quietly ignore transient polls
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshStatus();
    }
  }, [isAuthenticated, refreshStatus]);

  useEffect(() => {
    if (!isAuthenticated || !monitorStatus.running) return undefined;
    const timer = setInterval(() => {
      refreshStatus();
      bumpVersion();
    }, 3000);
    return () => clearInterval(timer);
  }, [isAuthenticated, monitorStatus.running, refreshStatus, bumpVersion]);

  const startDemo = useCallback(async () => {
    setToggling(true);
    try {
      const { data } = await api.post('/monitor/start-demo', { initial_burst: 3 });
      setMonitorStatus(data.demo_monitor);
      bumpVersion();
      addToast('Demo Mode Monitoring started — streaming ML-analyzed DEMO DATA events.', 'success');
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to start demo monitoring', 'error');
    } finally {
      setToggling(false);
    }
  }, [addToast, bumpVersion]);

  const stopDemo = useCallback(async () => {
    setToggling(true);
    try {
      const { data } = await api.post('/monitor/stop-demo');
      setMonitorStatus(data.demo_monitor);
      bumpVersion();
      addToast('Demo Mode Monitoring paused.', 'info');
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to stop demo monitoring', 'error');
    } finally {
      setToggling(false);
    }
  }, [addToast, bumpVersion]);

  const generateBurst = useCallback(async (count = 5, scenario = '') => {
    setToggling(true);
    try {
      const payload = { count };
      if (scenario) payload.scenario = scenario;
      const { data } = await api.post('/monitor/generate-batch', payload);
      setMonitorStatus(data.demo_monitor);
      bumpVersion();
      addToast(`Generated ${data.events.length} DEMO DATA event(s) and scored with Isolation Forest.`, 'success');
      return data.events;
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to generate simulated events', 'error');
      return [];
    } finally {
      setToggling(false);
    }
  }, [addToast, bumpVersion]);

  return (
    <MonitorContext.Provider
      value={{
        monitorStatus,
        scapyInfo,
        toggling,
        dataVersion,
        bumpVersion,
        refreshStatus,
        startDemo,
        stopDemo,
        generateBurst,
      }}
    >
      {children}
    </MonitorContext.Provider>
  );
}

export function useMonitor() {
  const ctx = useContext(MonitorContext);
  if (!ctx) throw new Error('useMonitor must be used within MonitorProvider');
  return ctx;
}
