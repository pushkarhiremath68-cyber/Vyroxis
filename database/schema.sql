-- Vyroxis Cyber Threat Detection & Response System
-- SQLite Database Schema

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin', 'analyst')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    last_login TEXT
);

CREATE TABLE IF NOT EXISTS network_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    source_ip TEXT NOT NULL,
    dest_ip TEXT NOT NULL,
    source_port INTEGER NOT NULL DEFAULT 0,
    dest_port INTEGER NOT NULL DEFAULT 0,
    protocol TEXT NOT NULL,
    event_type TEXT NOT NULL,
    packet_count INTEGER NOT NULL DEFAULT 1,
    bytes_transferred INTEGER NOT NULL DEFAULT 0,
    duration_ms REAL NOT NULL DEFAULT 0.0,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    flags TEXT DEFAULT 'ACK',
    is_anomaly INTEGER NOT NULL DEFAULT 0,
    anomaly_score REAL NOT NULL DEFAULT 0.0,
    confidence REAL NOT NULL DEFAULT 0.0,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('Low', 'Medium', 'High', 'Critical')),
    detection_status TEXT NOT NULL DEFAULT 'Normal',
    explanation TEXT NOT NULL,
    feature_contributions_json TEXT DEFAULT '[]',
    is_demo INTEGER NOT NULL DEFAULT 1,
    metadata_json TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS threats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
    confidence REAL NOT NULL DEFAULT 0.0,
    anomaly_score REAL NOT NULL DEFAULT 0.0,
    source_ip TEXT NOT NULL,
    dest_ip TEXT NOT NULL,
    dest_port INTEGER NOT NULL DEFAULT 0,
    protocol TEXT NOT NULL,
    explanation TEXT NOT NULL,
    feature_contributions_json TEXT DEFAULT '[]',
    recommended_action TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Detected' CHECK (status IN ('Detected', 'Investigating', 'Contained', 'Mitigated', 'False Positive')),
    is_demo INTEGER NOT NULL DEFAULT 1,
    detected_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES network_events (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    threat_id INTEGER,
    event_id INTEGER,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Investigated', 'Acknowledged', 'Resolved')),
    is_demo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    resolved_by INTEGER,
    FOREIGN KEY (threat_id) REFERENCES threats (id) ON DELETE SET NULL,
    FOREIGN KEY (event_id) REFERENCES network_events (id) ON DELETE SET NULL,
    FOREIGN KEY (resolved_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    threat_id INTEGER,
    alert_id INTEGER,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Investigating', 'Contained', 'Resolved')),
    assigned_to INTEGER,
    source_ip TEXT,
    dest_ip TEXT,
    investigation_notes TEXT DEFAULT '',
    is_demo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (threat_id) REFERENCES threats (id) ON DELETE SET NULL,
    FOREIGN KEY (alert_id) REFERENCES alerts (id) ON DELETE SET NULL,
    FOREIGN KEY (assigned_to) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS response_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident_id INTEGER,
    threat_id INTEGER,
    action_type TEXT NOT NULL,
    target_ip TEXT,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Simulated' CHECK (status IN ('Pending', 'Approved', 'Executed', 'Simulated', 'Rejected', 'Reverted')),
    approved_by INTEGER,
    is_demo INTEGER NOT NULL DEFAULT 1,
    is_simulated INTEGER NOT NULL DEFAULT 1,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE SET NULL,
    FOREIGN KEY (threat_id) REFERENCES threats (id) ON DELETE SET NULL,
    FOREIGN KEY (approved_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Indexes for fast filtering, pagination, and dashboard aggregation
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON network_events (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_events_risk ON network_events (risk_level);
CREATE INDEX IF NOT EXISTS idx_events_protocol ON network_events (protocol);
CREATE INDEX IF NOT EXISTS idx_events_source_ip ON network_events (source_ip);
CREATE INDEX IF NOT EXISTS idx_events_status ON network_events (detection_status);
CREATE INDEX IF NOT EXISTS idx_threats_severity ON threats (severity);
CREATE INDEX IF NOT EXISTS idx_threats_detected_at ON threats (detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_status_severity ON alerts (status, severity);
CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_responses_target_ip ON response_actions (target_ip, status);
