// One circuit's 3D view plus its stat sheet, used twice in Compare3DPanel.
import React from 'react';
import Track3D from './Track3D.jsx';
import { formatLength as fmtLen, formatAltitude as fmtAlt, formatLapDuration } from '../utils/format';

export default function TrackStatCard({ circuit, detail, color, unit, sharedCameraRef, instanceId, animSpeed, animPaused, canvasRef, telemetry, telemetryLoading, loadStep, telemetryError, sharedProgressRef }) {
  return (
    <div className="track3d-card">
      <div className="track3d-canvas-wrap-outer" style={{ borderColor: color }}>
        <Track3D
          detail={detail}
          accentColor={color}
          height={380}
          altitude={circuit.altitude}
          circuitId={circuit.id}
          drsZones={circuit.drsZones || 0}
          sharedCameraRef={sharedCameraRef}
          instanceId={instanceId}
          animSpeed={animSpeed}
          animPaused={animPaused}
          canvasRef={canvasRef}
          telemetry={telemetry}
          sharedProgressRef={sharedProgressRef}
        />
      </div>
      <p className="track3d-caption">Drag to rotate · Scroll or pinch to zoom · Click an inferred corner to focus. Green sections mark inferred straights, not verified DRS locations.</p>

      <h3 className="track3d-title">{circuit.name}</h3>
      <p className="compare-location">{circuit.location}</p>

      {telemetry && (
        <div className="telemetry-badge">
          <span className="telemetry-badge-dot" />
          Real telemetry — {telemetry.session.name} {telemetry.session.year}
        </div>
      )}
      {telemetryError && !telemetryLoading && (
        <div className="telemetry-badge error">
          <span className="telemetry-badge-dot error" />
          {telemetryError}
        </div>
      )}
      {telemetryLoading && (
        <div className="telemetry-badge loading">
          <span className="telemetry-badge-dot loading" />
          {loadStep || 'Fetching telemetry…'}
        </div>
      )}

      <details className="lab-track-statistics" open={window.innerWidth > 768}><summary>Circuit details</summary>
      <div className="track3d-stats">
        <div>
          <span className="label">Length</span>
          <span className="value">{fmtLen(detail.lengthMeters, unit)}</span>
        </div>
        <div>
          <span className="label">Corners (approx.)</span>
          <span className="value">{detail.corners.length}</span>
        </div>
        <div>
          <span className="label">Direction</span>
          <span className="value">{detail.direction}</span>
        </div>
        <div>
          <span className="label">Longest straight</span>
          <span className="value">{fmtLen(detail.longestStraightMeters, unit)}</span>
        </div>
        <div>
          <span className="label">Opened</span>
          <span className="value">{circuit.opened ?? '—'}</span>
        </div>
        <div>
          <span className="label">Altitude</span>
          <span className="value">{fmtAlt(circuit.altitude, unit)}</span>
        </div>
        {circuit.drsZones > 0 && (
          <div>
            <span className="label">Archived DRS count</span>
            <span className="value">{circuit.drsZones}</span>
          </div>
        )}
        {circuit.lapRecord && (
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="label">Archived lap record</span>
            <span className="value" style={{ fontSize: '12px' }}>{circuit.lapRecord.time} {circuit.lapRecord.driver} ({circuit.lapRecord.year})</span>
          </div>
        )}
        {telemetry && telemetry.lap && (
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="label">Telemetry Lap</span>
            <span className="value" style={{ fontSize: '12px', color: '#00ff88' }}>
              {formatLapDuration(telemetry.lap.duration)} {telemetry.lap.driverName || 'Driver #' + telemetry.lap.driver}
            </span>
          </div>
        )}
      </div>
      </details>
    </div>
  );
}
