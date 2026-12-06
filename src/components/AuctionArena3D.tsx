import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  Billboard,
  Environment,
  Lightformer,
  MeshReflectorMaterial,
  OrbitControls,
  Sparkles,
  SpotLight,
} from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import {
  formatLakhs,
  formatLakhsCompact,
  type AuctionRoomState,
  type Team,
} from '../shared/types.ts';

export type CameraViewMode = 'wide' | 'stage' | 'my_team' | 'orbit';
export type GraphicsQuality = 'high' | 'medium';

interface AuctionArena3DProps {
  state: AuctionRoomState;
  myTeamId: string | null;
  cameraMode: CameraViewMode;
  graphicsQuality: GraphicsQuality;
  remainingSec: number;
  reducedMotion: boolean;
}

function detectSoftwareWebGL(): { supported: boolean; isSoftware: boolean } {
  if (typeof document === 'undefined') return { supported: false, isSoftware: true };
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftware: true };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftware };
  } catch {
    return { supported: false, isSoftware: true };
  }
}

class ArenaErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

// Pre-allocated scratch helpers (zero GC inside useFrame)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

interface DeskPlacement {
  team: Team;
  index: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  row: 0 | 1;
}

/**
 * Compute 2-row amphitheater semi-circle coordinates so all 10 (or 2..12) franchises
 * are clearly visible without foreground tables obstructing the back row.
 */
function computeAmphitheaterLayout(teams: Team[]): DeskPlacement[] {
  const count = teams.length;
  const frontCount = Math.min(5, Math.ceil(count / 2));
  const backCount = Math.max(0, count - frontCount);

  const placements: DeskPlacement[] = [];

  for (let i = 0; i < count; i++) {
    const isFront = i < frontCount;
    const row: 0 | 1 = isFront ? 0 : 1;
    const rowIdx = isFront ? i : i - frontCount;
    const rowTotal = isFront ? frontCount : backCount;

    const radius = isFront ? 8.1 : 11.4;
    const y = isFront ? 0 : 0.56;
    const arcSpread = isFront ? Math.PI * 0.72 : Math.PI * 0.84;
    const t = rowTotal === 1 ? 0.5 : rowIdx / (rowTotal - 1);
    const angle = (t - 0.5) * arcSpread;
    // Slight stagger offset in back row for clean sightlines
    const staggerAngle = !isFront && frontCount === backCount ? (t - 0.5) * 0.04 : 0;
    const finalAngle = angle + staggerAngle;

    const x = Math.sin(finalAngle) * radius;
    const z = Math.cos(finalAngle) * radius - 0.3;
    const rotY = Math.atan2(-x, -z - 0.6);

    placements.push({
      team: teams[i],
      index: i,
      x,
      y,
      z,
      rotY,
      row,
    });
  }

  return placements;
}

/**
 * Create a curved PlaneGeometry bent concavely toward +Z with non-mirrored left-to-right UVs.
 */
function createCurvedScreenGeometry(
  width: number,
  height: number,
  curveRadius: number,
  segments = 48,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segments, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const theta = x / curveRadius;
    const curvedX = curveRadius * Math.sin(theta);
    const curvedZ = curveRadius * (1 - Math.cos(theta));
    pos.setX(i, curvedX);
    pos.setZ(i, curvedZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createDeskNameplateTexture(
  team: Team,
  isLeading: boolean,
  isMyTeam: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 160);
  grad.addColorStop(0, '#09101D');
  grad.addColorStop(1, '#121E33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 160);

  // Team signature accent bars
  ctx.fillStyle = team.color;
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 146, 512, 14);
  ctx.fillRect(0, 0, 14, 160);

  if (isLeading) {
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 152);
  } else if (isMyTeam) {
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 156);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 58px "Barlow Condensed", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(team.shortCode.slice(0, 5), 30, 66);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 34px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(formatLakhsCompact(team.purse), 484, 64);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px sans-serif';
  const rtmText = team.rtmCards > 0 ? ` · ${team.rtmCards} RTM` : '';
  ctx.fillText(
    `${team.squad.length} Players${rtmText}${isMyTeam ? ' · YOUR DESK' : ''}`,
    30,
    118,
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createPaddleFaceTexture(
  shortCode: string,
  numberLabel: number,
  bgColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 110, 0, Math.PI * 2);
  ctx.stroke();

  const lightBg = shortCode.toUpperCase() === 'CSK';
  ctx.fillStyle = lightBg ? '#0F172A' : '#FFFFFF';
  ctx.font = '900 66px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortCode.slice(0, 4), 128, 114);

  ctx.font = '700 30px "JetBrains Mono", monospace';
  ctx.fillStyle = lightBg ? '#1E293B' : '#E2E8F0';
  ctx.fillText(`#${numberLabel}`, 128, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createCalloutTexture(shortCode: string, amountLakhs: number, teamColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 144);
  ctx.fillStyle = 'rgba(9, 15, 28, 0.94)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 488, 120, 24);
  ctx.fill();

  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(12, 12, 488, 120, 24);
  ctx.stroke();

  ctx.fillStyle = teamColor;
  ctx.fillRect(28, 32, 12, 80);

  ctx.fillStyle = '#34D399';
  ctx.font = '800 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`+BID · ${shortCode}`, 58, 50);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 44px "JetBrains Mono", monospace';
  ctx.fillText(formatLakhsCompact(amountLakhs), 58, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawJumbotronCanvas(
  ctx: CanvasRenderingContext2D,
  state: AuctionRoomState,
  remainingSec: number,
  playerImg: HTMLImageElement | null,
): void {
  const W = 1536;
  const H = 768;

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#070C17');
  bgGrad.addColorStop(0.5, '#101C32');
  bgGrad.addColorStop(1, '#070C17');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const leadingTeam = state.currentLot?.leadingTeamId
    ? state.teams.find((t) => t.id === state.currentLot?.leadingTeamId) ?? null
    : null;

  const accentColor =
    state.phase === 'RTM'
      ? state.rtmState?.rtmTeamColor || '#F59E0B'
      : state.phase === 'LOT_RESULT' && state.lastOutcome?.status === 'SOLD'
        ? state.lastOutcome.winningTeamColor || '#10B981'
        : leadingTeam?.color || '#38BDF8';

  // Top & bottom stadium broadcast bars
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, W, 22);
  ctx.fillRect(0, H - 14, W, 14);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(207, 234, 224, 0.05)';
  ctx.lineWidth = 2;
  for (let x = 96; x < W; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 22);
    ctx.lineTo(x, H - 14);
    ctx.stroke();
  }

  // Broadcast header
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 30px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('IPL AUCTION', 52, 74);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  const setLabel = state.currentLot?.player.auctionSetCode || state.currentLot?.player.set?.toUpperCase() || 'STAGE';
  ctx.fillText(
    ` · ${state.config.auctionFormat.toUpperCase()} EDITION · SET ${setLabel} · ROOM ${state.roomCode}`,
    220,
    74,
  );

  // RTM Screen
  if (state.phase === 'RTM' && state.rtmState) {
    const rtm = state.rtmState;
    ctx.fillStyle = '#FBBF24';
    ctx.font = '900 76px "Barlow Condensed", sans-serif';
    ctx.fillText('RIGHT TO MATCH (RTM) CHALLENGE', 52, 184);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 92px "Barlow Condensed", sans-serif';
    ctx.fillText(rtm.player.name.toUpperCase(), 52, 296);

    ctx.fillStyle = '#CFEAE0';
    ctx.font = '600 40px sans-serif';
    ctx.fillText(
      `${rtm.rtmTeamName} (${rtm.rtmTeamShortCode}) challenging ${rtm.winningTeamShortCode}`,
      52,
      380,
    );

    ctx.fillStyle = '#34D399';
    ctx.font = '900 96px "JetBrains Mono", monospace';
    ctx.fillText(formatLakhsCompact(rtm.counterBid ?? rtm.winningBid), 52, 520);

    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 38px sans-serif';
    const stepText =
      rtm.step === 'AWAITING_EXERCISE'
        ? `STEP 1/3 · ${rtm.rtmTeamShortCode} DECISION PENDING`
        : rtm.step === 'AWAITING_COUNTER_BID'
          ? `STEP 2/3 · ${rtm.winningTeamShortCode} COUNTER-BID`
          : `STEP 3/3 · ${rtm.rtmTeamShortCode} MATCH OR DECLINE`;
    ctx.fillText(stepText, 52, 646);
    return;
  }

  // Sold / Unsold Outcome Screen
  if (state.phase === 'LOT_RESULT' && state.lastOutcome) {
    const out = state.lastOutcome;
    const isSold = out.status === 'SOLD';

    ctx.fillStyle = isSold ? '#34D399' : '#94A3B8';
    ctx.font = '900 116px "Barlow Condensed", sans-serif';
    ctx.fillText(
      isSold ? (out.viaRtm ? 'SOLD VIA RTM!' : 'HAMMER SOLD!') : 'UNSOLD LOT',
      52,
      206,
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 94px "Barlow Condensed", sans-serif';
    ctx.fillText(out.player.name.toUpperCase().slice(0, 22), 52, 336);

    if (isSold && out.winningTeamName) {
      ctx.fillStyle = '#CFEAE0';
      ctx.font = '700 46px sans-serif';
      ctx.fillText(`SIGNED BY ${out.winningTeamName.toUpperCase()}`, 52, 444);

      ctx.fillStyle = '#34D399';
      ctx.font = '900 108px "JetBrains Mono", monospace';
      ctx.fillText(formatLakhsCompact(out.soldPrice), 52, 588);
    } else {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 44px sans-serif';
      ctx.fillText(`Base Price ${formatLakhs(out.player.basePrice)} · Returned to Unsold Pool`, 52, 464);
    }
    return;
  }

  const lot = state.currentLot;
  if (!lot) {
    ctx.fillStyle = '#CFEAE0';
    ctx.font = '800 84px "Barlow Condensed", sans-serif';
    ctx.fillText('PREPARING NEXT PLAYER LOT...', 52, 390);
    return;
  }

  // Framed Player Portrait on Left
  ctx.save();
  ctx.fillStyle = '#132036';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 8;
  ctx.fillRect(52, 120, 410, 520);
  ctx.strokeRect(52, 120, 410, 520);

  if (playerImg && playerImg.complete && playerImg.naturalWidth > 0) {
    const aspect = playerImg.naturalWidth / playerImg.naturalHeight;
    const boxW = 398;
    const boxH = 508;
    let drawW = boxW;
    let drawH = boxW / aspect;
    if (drawH < boxH) {
      drawH = boxH;
      drawW = boxH * aspect;
    }
    ctx.beginPath();
    ctx.rect(58, 126, boxW, boxH);
    ctx.clip();
    ctx.drawImage(playerImg, 58 - (drawW - boxW) / 2, 126, drawW, drawH);
  } else {
    ctx.fillStyle = '#5B91A3';
    ctx.font = '900 140px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = lot.player.name
      .split(' ')
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    ctx.fillText(initials, 257, 380);
  }
  ctx.restore();

  // Player Info + Bid Panel on Right
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38BDF8';
  ctx.font = '800 34px "JetBrains Mono", monospace';
  ctx.fillText(
    `LOT #${lot.lotNumber} OF ${lot.totalLots} · ${lot.player.isCapped === false ? 'UNCAPPED' : 'CAPPED'}`,
    510,
    158,
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 94px "Barlow Condensed", sans-serif';
  ctx.fillText(lot.player.name.toUpperCase().slice(0, 20), 510, 260);

  ctx.fillStyle = '#CFEAE0';
  ctx.font = '600 38px sans-serif';
  ctx.fillText(
    `${lot.player.tacticalRole} · ${lot.player.nationality} · Base ${formatLakhs(lot.player.basePrice)}`,
    510,
    330,
  );

  // Bid Highlight Box
  ctx.fillStyle = 'rgba(7, 12, 24, 0.92)';
  ctx.fillRect(510, 388, 974, 252);
  ctx.strokeStyle = leadingTeam ? leadingTeam.color : 'rgba(91, 145, 163, 0.6)';
  ctx.lineWidth = 6;
  ctx.strokeRect(510, 388, 974, 252);

  // Team color flash strip inside bid box
  ctx.fillStyle = leadingTeam ? leadingTeam.color : '#334155';
  ctx.fillRect(510, 388, 22, 252);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '800 30px sans-serif';
  ctx.fillText(lot.currentBid > 0 ? 'CURRENT BID' : 'OPENING BASE PRICE', 556, 444);

  ctx.fillStyle = lot.currentBid > 0 ? '#FFFFFF' : '#CFEAE0';
  ctx.font = '900 106px "JetBrains Mono", monospace';
  ctx.fillText(
    formatLakhsCompact(lot.currentBid > 0 ? lot.currentBid : lot.player.basePrice),
    556,
    568,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = leadingTeam ? leadingTeam.color : '#64748B';
  ctx.font = '900 84px "Barlow Condensed", sans-serif';
  ctx.fillText(leadingTeam ? leadingTeam.shortCode : 'OPEN', 1446, 514);

  // Clock readout
  ctx.fillStyle = remainingSec <= 3 ? '#FB7185' : remainingSec <= 5 ? '#FBBF24' : '#34D399';
  ctx.font = '800 44px "JetBrains Mono", monospace';
  ctx.fillText(
    state.phase === 'PAUSED' ? 'PAUSED' : `00:${String(remainingSec).padStart(2, '0')}`,
    1446,
    598,
  );
}

/**
 * Curved Stadium LED Jumbotron behind the Auctioneer Stage.
 */
function CurvedJumbotron({
  state,
  remainingSec,
}: {
  state: AuctionRoomState;
  remainingSec: number;
}) {
  const [imgVersion, setImgVersion] = useState(0);
  const playerImgRef = useRef<HTMLImageElement | null>(null);
  const loadedIdRef = useRef<string | null>(null);

  const activePlayerId =
    state.phase === 'RTM' && state.rtmState
      ? state.rtmState.player.id
      : state.phase === 'LOT_RESULT' && state.lastOutcome
        ? state.lastOutcome.player.id
        : state.currentLot?.player.id ?? null;

  useEffect(() => {
    if (!activePlayerId) {
      playerImgRef.current = null;
      loadedIdRef.current = null;
      return;
    }
    if (loadedIdRef.current === activePlayerId) return;
    loadedIdRef.current = activePlayerId;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        playerImgRef.current = img;
        setImgVersion((v) => v + 1);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        playerImgRef.current = null;
      }
    };
    img.src = `/api/player-photo/${activePlayerId}`;
    return () => {
      cancelled = true;
    };
  }, [activePlayerId]);

  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1536;
    c.height = 768;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { canvas: c, texture: tex };
  }, []);

  const curvedGeo = useMemo(() => createCurvedScreenGeometry(14.8, 7.2, 22, 48), []);
  const frameGeo = useMemo(() => createCurvedScreenGeometry(15.4, 7.8, 22.15, 48), []);

  useEffect(() => {
    return () => {
      texture.dispose();
      curvedGeo.dispose();
      frameGeo.dispose();
    };
  }, [texture, curvedGeo, frameGeo]);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawJumbotronCanvas(ctx, state, remainingSec, playerImgRef.current);
    texture.needsUpdate = true;
  }, [
    canvas,
    texture,
    state,
    remainingSec,
    imgVersion,
  ]);

  const accentHex =
    state.phase === 'RTM'
      ? state.rtmState?.rtmTeamColor || '#F59E0B'
      : state.phase === 'LOT_RESULT' && state.lastOutcome?.status === 'SOLD'
        ? state.lastOutcome.winningTeamColor || '#10B981'
        : state.currentLot?.leadingTeamId
          ? state.teams.find((t) => t.id === state.currentLot?.leadingTeamId)?.color || '#38BDF8'
          : '#38BDF8';

  return (
    <group position={[0, 4.45, -7.2]}>
      {/* Titanium Housing Frame behind curved LED */}
      <mesh geometry={frameGeo} position={[0, 0, -0.14]}>
        <meshStandardMaterial color="#0F172A" metalness={0.85} roughness={0.28} />
      </mesh>

      {/* Main Curved LED Display */}
      <mesh geometry={curvedGeo}>
        <meshStandardMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#FFFFFF"
          emissiveIntensity={0.92}
          roughness={0.25}
          metalness={0.05}
        />
      </mesh>

      {/* Bloom-catching Top & Bottom Accent LED Strips */}
      <mesh position={[0, 3.84, 0.35]}>
        <boxGeometry args={[14.4, 0.08, 0.08]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={2.1}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, -3.84, 0.35]}>
        <boxGeometry args={[14.4, 0.08, 0.08]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={2.1}
          toneMapped={false}
        />
      </mesh>

      {/* Structural Rear Support Pillars */}
      {[-5.8, 0, 5.8].map((px) => (
        <mesh key={px} position={[px, -2.0, -0.5]} castShadow>
          <cylinderGeometry args={[0.22, 0.28, 8.8, 16]} />
          <meshStandardMaterial color="#111827" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Hero Center Dais, Walnut Auctioneer Desk, Lathed Gavel & Sound Block,
 * Microphone Stand, and Golden Hammer-Slam Sparkles.
 */
function AuctioneerHeroStage({
  state,
  remainingSec,
  reducedMotion,
}: {
  state: AuctionRoomState;
  remainingSec: number;
  reducedMotion: boolean;
}) {
  const gavelPivotRef = useRef<THREE.Group>(null);
  const lastOutcomeTsRef = useRef<number | null>(state.lastOutcome?.timestamp ?? null);
  const slamStartRef = useRef<number>(-10);
  const [burstActive, setBurstActive] = useState(false);

  // Lathed geometries for realistic turned Sound Block & Gavel Handle
  const soundBlockGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.25, 0.02),
      new THREE.Vector2(0.21, 0.05),
      new THREE.Vector2(0.22, 0.08),
      new THREE.Vector2(0.18, 0.095),
      new THREE.Vector2(0.0, 0.095),
    ];
    const g = new THREE.LatheGeometry(pts, 32);
    g.computeVertexNormals();
    return g;
  }, []);

  const gavelHandleGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.028, 0.015),
      new THREE.Vector2(0.022, 0.09),
      new THREE.Vector2(0.017, 0.25),
      new THREE.Vector2(0.024, 0.42),
      new THREE.Vector2(0.024, 0.56),
      new THREE.Vector2(0.0, 0.56),
    ];
    const g = new THREE.LatheGeometry(pts, 20);
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => {
    return () => {
      soundBlockGeo.dispose();
      gavelHandleGeo.dispose();
    };
  }, [soundBlockGeo, gavelHandleGeo]);

  useEffect(() => {
    const ts = state.lastOutcome?.timestamp ?? null;
    if (state.phase === 'LOT_RESULT' && ts && ts !== lastOutcomeTsRef.current) {
      lastOutcomeTsRef.current = ts;
      slamStartRef.current = performance.now() / 1000;
      setBurstActive(true);
      const t = window.setTimeout(() => setBurstActive(false), 1800);
      return () => window.clearTimeout(t);
    }
  }, [state.phase, state.lastOutcome?.timestamp]);

  useFrame((rootState) => {
    const g = gavelPivotRef.current;
    if (!g) return;
    const nowSec = performance.now() / 1000;
    const sinceSlam = nowSec - slamStartRef.current;

    if (sinceSlam >= 0 && sinceSlam < 1.2 && !reducedMotion) {
      if (sinceSlam < 0.16) {
        // Snap down onto sound block
        const p = sinceSlam / 0.16;
        g.rotation.x = THREE.MathUtils.lerp(-0.92, 0.04, p * p);
      } else if (sinceSlam < 0.34) {
        // Crisp bounce rebound
        const b = (sinceSlam - 0.16) / 0.18;
        g.rotation.x = Math.sin(b * Math.PI) * -0.22;
      } else {
        g.rotation.x = THREE.MathUtils.damp(g.rotation.x, 0, 8, 0.016);
      }
      return;
    }

    if (state.phase === 'LIVE' && remainingSec > 0 && remainingSec <= 3 && !reducedMotion) {
      // Cock back during final 3 seconds
      const bob = Math.sin(rootState.clock.elapsedTime * 11) * 0.12;
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -0.78 + bob, 10, 0.016);
    } else {
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -0.1, 6, 0.016);
    }
  });

  const rimColor =
    state.phase === 'RTM'
      ? state.rtmState?.rtmTeamColor || '#F59E0B'
      : state.phase === 'LOT_RESULT' && state.lastOutcome?.status === 'SOLD'
        ? state.lastOutcome.winningTeamColor || '#10B981'
        : state.currentLot?.leadingTeamId
          ? state.teams.find((t) => t.id === state.currentLot?.leadingTeamId)?.color || '#D4AF37'
          : '#D4AF37';

  return (
    <group position={[0, 0, -0.8]}>
      {/* Multi-tiered Dark Marble & Brushed-Gold Dais */}
      <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[3.4, 3.65, 0.24, 48]} />
        <meshStandardMaterial color="#0C1322" roughness={0.28} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[3.42, 3.42, 0.028, 48]} />
        <meshStandardMaterial
          color={rimColor}
          emissive={rimColor}
          emissiveIntensity={1.6}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.36, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.55, 2.75, 0.22, 48]} />
        <meshStandardMaterial color="#111A2E" roughness={0.22} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.48, 0]}>
        <cylinderGeometry args={[2.57, 2.57, 0.026, 48]} />
        <meshStandardMaterial color="#D4AF37" metalness={0.92} roughness={0.16} />
      </mesh>

      {/* Auctioneer Executive Walnut Desk */}
      <group position={[0, 0.48, 0.42]}>
        {/* Desk Base Plinth */}
        <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 0.92, 0.88]} />
          <meshStandardMaterial color="#3B2314" roughness={0.36} metalness={0.08} />
        </mesh>
        {/* Polished Mahogany Countertop */}
        <mesh position={[0, 0.96, 0.02]} castShadow receiveShadow>
          <boxGeometry args={[2.72, 0.09, 1.04]} />
          <meshPhysicalMaterial
            color="#4E2A16"
            roughness={0.18}
            metalness={0.06}
            clearcoat={0.9}
            clearcoatRoughness={0.12}
          />
        </mesh>
        {/* Front Brass Trim & Nameplate */}
        <mesh position={[0, 0.56, 0.46]}>
          <boxGeometry args={[1.65, 0.36, 0.04]} />
          <meshStandardMaterial color="#D4AF37" metalness={0.92} roughness={0.18} />
        </mesh>
        <mesh position={[0, 0.56, 0.485]}>
          <boxGeometry args={[1.5, 0.24, 0.015]} />
          <meshStandardMaterial color="#0A101D" roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.04, 0.46]}>
          <boxGeometry args={[2.4, 0.045, 0.04]} />
          <meshStandardMaterial
            color={rimColor}
            emissive={rimColor}
            emissiveIntensity={1.5}
            toneMapped={false}
          />
        </mesh>

        {/* Microphone Stand on Left Side of Desk */}
        <group position={[-0.65, 1.0, 0.16]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.08, 0.09, 0.03, 16]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.18, 0]} rotation={[0.25, 0, 0]}>
            <cylinderGeometry args={[0.01, 0.012, 0.34, 12]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.34, 0.05]} rotation={[0.45, 0, 0]}>
            <capsuleGeometry args={[0.026, 0.045, 8, 12]} />
            <meshStandardMaterial color="#1E293B" metalness={0.75} roughness={0.35} />
          </mesh>
        </group>

        {/* Lathed Sound Block & 3D Wooden Gavel on Right Side of Desk */}
        <group position={[0.42, 1.005, 0.16]}>
          <mesh geometry={soundBlockGeo} castShadow>
            <meshStandardMaterial color="#582F17" roughness={0.28} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <torusGeometry args={[0.23, 0.012, 10, 32]} />
            <meshStandardMaterial color="#D4AF37" metalness={0.95} roughness={0.15} />
          </mesh>

          <group ref={gavelPivotRef} position={[0, 0.14, -0.34]}>
            {/* Lathed Handle */}
            <mesh
              geometry={gavelHandleGeo}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, 0.03, -0.04]}
              castShadow
            >
              <meshStandardMaterial color="#7C4321" roughness={0.3} metalness={0.08} />
            </mesh>
            {/* Weighted Mallet Head */}
            <mesh
              rotation={[0, 0, Math.PI / 2]}
              position={[0, 0.03, 0.44]}
              castShadow
            >
              <cylinderGeometry args={[0.085, 0.085, 0.28, 24]} />
              <meshStandardMaterial color="#5A2E14" roughness={0.25} metalness={0.1} />
            </mesh>
            {/* Twin Brushed Brass End Bands */}
            {[-0.13, 0.13].map((ox) => (
              <mesh key={ox} rotation={[0, 0, Math.PI / 2]} position={[ox, 0.03, 0.44]}>
                <cylinderGeometry args={[0.09, 0.09, 0.032, 24]} />
                <meshStandardMaterial color="#E5B842" metalness={0.95} roughness={0.14} />
              </mesh>
            ))}
          </group>

          {burstActive && !reducedMotion && (
            <Sparkles
              count={55}
              scale={[1.8, 1.2, 1.8]}
              size={4.5}
              speed={1.8}
              color="#FDE047"
              position={[0, 0.28, 0.25]}
            />
          )}
        </group>

        {/* Stylized Auctioneer Behind the Desk */}
        <group position={[0, 0.96, -0.58]}>
          {/* Tailored Suit Torso */}
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.2, 0.56, 16]} />
            <meshStandardMaterial color="#1E293B" roughness={0.62} metalness={0.08} />
          </mesh>
          {/* Shirt & Tie Accent */}
          <mesh position={[0, 0.38, 0.18]}>
            <boxGeometry args={[0.1, 0.32, 0.06]} />
            <meshStandardMaterial color="#F8FAFC" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.78, 0]} castShadow>
            <sphereGeometry args={[0.165, 20, 20]} />
            <meshStandardMaterial color="#D6A583" roughness={0.58} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/**
 * Broadcast Franchise Table in the Amphitheater Semi-Circle:
 * Curved executive desk, frosted glass top, LED nameplate, emissive team strip,
 * 3 seated owners/analysts with subtle breathing motion, laptops & water bottles,
 * numbered 3D Paddle that spring-raises on bid, and floating "+BID • ₹X.XX Cr" tag.
 */
function FranchiseBroadcastDesk({
  placement,
  isLeading,
  isMyTeam,
  justBid,
  lastBidAmount,
  reducedMotion,
}: {
  placement: DeskPlacement;
  isLeading: boolean;
  isMyTeam: boolean;
  justBid: boolean;
  lastBidAmount: number | null;
  reducedMotion: boolean;
}) {
  const { team, index, x, y, z, rotY } = placement;
  const paddlePivotRef = useRef<THREE.Group>(null);
  const armPivotRef = useRef<THREE.Group>(null);
  const ownersGroupRef = useRef<THREE.Group>(null);
  const ledStripRef = useRef<THREE.MeshStandardMaterial>(null);
  const paddleHaloRef = useRef<THREE.MeshStandardMaterial>(null);

  const nameplateTex = useMemo(
    () => createDeskNameplateTexture(team, isLeading, isMyTeam),
    [team.shortCode, team.color, team.purse, team.squad.length, team.rtmCards, isLeading, isMyTeam],
  );
  const paddleTex = useMemo(
    () => createPaddleFaceTexture(team.shortCode, index + 1, team.color),
    [team.shortCode, index, team.color],
  );
  const calloutTex = useMemo(
    () => (lastBidAmount ? createCalloutTexture(team.shortCode, lastBidAmount, team.color) : null),
    [team.shortCode, team.color, lastBidAmount],
  );

  useEffect(() => {
    return () => {
      nameplateTex.dispose();
    };
  }, [nameplateTex]);

  useEffect(() => {
    return () => {
      paddleTex.dispose();
    };
  }, [paddleTex]);

  useEffect(() => {
    return () => {
      calloutTex?.dispose();
    };
  }, [calloutTex]);

  const raised = isLeading || justBid;

  useFrame((rootState) => {
    const t = rootState.clock.elapsedTime;
    const p = paddlePivotRef.current;
    const arm = armPivotRef.current;

    if (p) {
      const targetRot = raised ? 0.08 : -1.32;
      const targetY = raised ? 1.56 : 0.96;
      if (reducedMotion) {
        p.rotation.x = targetRot;
        p.position.y = targetY;
      } else {
        p.rotation.x = THREE.MathUtils.damp(p.rotation.x, targetRot, 11, 0.016);
        p.position.y = THREE.MathUtils.damp(p.position.y, targetY, 11, 0.016);
      }
    }

    if (arm) {
      const targetArmRot = raised ? -1.15 : -0.25;
      arm.rotation.x = reducedMotion
        ? targetArmRot
        : THREE.MathUtils.damp(arm.rotation.x, targetArmRot, 11, 0.016);
    }

    if (ownersGroupRef.current && !reducedMotion) {
      ownersGroupRef.current.position.y = Math.sin(t * 1.9 + index * 1.3) * 0.014;
    }

    if (ledStripRef.current) {
      const pulse = raised ? 2.4 + Math.sin(t * 9) * 0.65 : isMyTeam ? 1.25 : 0.7;
      ledStripRef.current.emissiveIntensity = pulse;
    }

    if (paddleHaloRef.current) {
      paddleHaloRef.current.emissiveIntensity = raised ? 2.6 + Math.sin(t * 10) * 0.6 : 0.35;
    }
  });

  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      {/* Elevated Riser Platform for Back Row */}
      {placement.row === 1 && (
        <mesh position={[0, -0.28, -0.35]} receiveShadow>
          <boxGeometry args={[3.45, 0.56, 2.25]} />
          <meshStandardMaterial color="#0A111E" roughness={0.45} metalness={0.35} />
        </mesh>
      )}

      {/* Brushed Metallic Desk Base */}
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.86, 0.84, 0.96]} />
        <meshStandardMaterial color="#0F172A" roughness={0.35} metalness={0.72} />
      </mesh>

      {/* Subtle Curved Wing Panels */}
      {[-1.44, 1.44].map((wx, wi) => (
        <mesh
          key={wx}
          position={[wx, 0.42, -0.14]}
          rotation={[0, wi === 0 ? -0.22 : 0.22, 0]}
          castShadow
        >
          <boxGeometry args={[0.16, 0.84, 0.86]} />
          <meshStandardMaterial color="#1E293B" metalness={0.8} roughness={0.25} />
        </mesh>
      ))}

      {/* Frosted Glass Table Top (MeshPhysicalMaterial) */}
      <mesh position={[0, 0.865, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.04, 0.055, 1.1]} />
        <meshPhysicalMaterial
          color="#CFEAE0"
          roughness={0.15}
          metalness={0.1}
          clearcoat={0.85}
          clearcoatRoughness={0.12}
          transparent
          opacity={0.78}
        />
      </mesh>

      {/* Emissive Signature Team LED Trim & Floor Strip */}
      <mesh position={[0, 0.03, 0.5]}>
        <boxGeometry args={[2.88, 0.055, 0.06]} />
        <meshStandardMaterial
          ref={ledStripRef}
          color={team.color}
          emissive={team.color}
          emissiveIntensity={0.8}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.835, 0.52]}>
        <boxGeometry args={[2.92, 0.03, 0.03]} />
        <meshStandardMaterial
          color={team.color}
          emissive={team.color}
          emissiveIntensity={raised ? 2.2 : 0.9}
          toneMapped={false}
        />
      </mesh>

      {/* Glowing Front LED Nameplate */}
      <mesh position={[0, 0.44, 0.49]}>
        <planeGeometry args={[2.35, 0.72]} />
        <meshStandardMaterial
          map={nameplateTex}
          emissiveMap={nameplateTex}
          emissive="#FFFFFF"
          emissiveIntensity={raised ? 1.05 : 0.68}
          roughness={0.3}
        />
      </mesh>

      {/* Laptops & Water Bottles on Glass Desk */}
      {[-0.78, 0.52].map((lx) => (
        <group key={lx} position={[lx, 0.9, -0.08]}>
          <mesh position={[0, 0.01, 0.08]}>
            <boxGeometry args={[0.38, 0.016, 0.24]} />
            <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.13, -0.05]} rotation={[-0.25, 0, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.016]} />
            <meshStandardMaterial
              color="#1E293B"
              emissive="#38BDF8"
              emissiveIntensity={0.35}
              metalness={0.6}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}
      {[-0.24, 0.12].map((bx) => (
        <group key={bx} position={[bx, 0.9, 0.18]}>
          <mesh position={[0, 0.085, 0]}>
            <cylinderGeometry args={[0.032, 0.034, 0.17, 12]} />
            <meshPhysicalMaterial
              color="#BAE6FD"
              roughness={0.12}
              transparent
              opacity={0.75}
            />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.025, 10]} />
            <meshStandardMaterial color={team.color} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* 3 Seated Team Owners / Analysts */}
      <group ref={ownersGroupRef} position={[0, 0.35, -0.72]}>
        {[
          { ox: -0.78, suit: '#1E293B', tie: team.color },
          { ox: 0.0, suit: '#0F172A', tie: '#D4AF37' },
          { ox: 0.78, suit: '#1E293B', tie: team.accentColor },
        ].map((person, pIdx) => (
          <group key={person.ox} position={[person.ox, 0, 0]}>
            {/* Chair Backrest */}
            <mesh position={[0, 0.32, -0.18]}>
              <boxGeometry args={[0.42, 0.62, 0.06]} />
              <meshStandardMaterial color="#090D16" roughness={0.65} />
            </mesh>
            {/* Torso */}
            <mesh position={[0, 0.34, 0]} castShadow>
              <cylinderGeometry args={[0.17, 0.15, 0.44, 14]} />
              <meshStandardMaterial color={person.suit} roughness={0.68} metalness={0.05} />
            </mesh>
            {/* Tie / Collar */}
            <mesh position={[0, 0.37, 0.14]}>
              <boxGeometry args={[0.06, 0.22, 0.04]} />
              <meshStandardMaterial color={person.tie} roughness={0.45} />
            </mesh>
            {/* Head */}
            <mesh position={[0, 0.69, 0.02]} castShadow>
              <sphereGeometry args={[0.125, 16, 16]} />
              <meshStandardMaterial color={pIdx === 1 ? '#C6906B' : '#D9AB8A'} roughness={0.58} />
            </mesh>
          </group>
        ))}

        {/* Representative Arm Connected to Paddle Raise */}
        <group ref={armPivotRef} position={[1.15, 0.45, 0.15]}>
          <mesh position={[0, 0.15, 0.22]} rotation={[0.9, 0, 0]}>
            <capsuleGeometry args={[0.055, 0.32, 6, 10]} />
            <meshStandardMaterial color="#1E293B" roughness={0.65} />
          </mesh>
        </group>
      </group>

      {/* Numbered 3D IPL Bidding Paddle */}
      <group ref={paddlePivotRef} position={[1.14, 0.96, 0.22]} rotation={[-1.32, 0, 0]}>
        {/* Handle */}
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.026, 0.03, 0.46, 14]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.85} roughness={0.2} />
        </mesh>
        {/* Glowing Rim Halo */}
        <mesh position={[0, 0.66, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.295, 0.295, 0.032, 28]} />
          <meshStandardMaterial
            ref={paddleHaloRef}
            color={team.color}
            emissive={team.color}
            emissiveIntensity={0.35}
            toneMapped={false}
          />
        </mesh>
        {/* Paddle Face */}
        <mesh position={[0, 0.66, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.275, 0.275, 0.04, 28]} />
          <meshStandardMaterial
            map={paddleTex}
            emissiveMap={paddleTex}
            emissive="#FFFFFF"
            emissiveIntensity={raised ? 0.42 : 0.14}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* Floating 3D "+BID • ₹X.XX Cr" Broadcast Callout Tag */}
      {justBid && calloutTex && (
        <Billboard position={[0, 2.38, 0.2]} follow>
          <mesh>
            <planeGeometry args={[2.15, 0.6]} />
            <meshBasicMaterial map={calloutTex} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </Billboard>
      )}
    </group>
  );
}

/**
 * Dark Vaulted Ceiling Truss & Volumetric Broadcast Spotlights.
 */
function AuditoriumTrussAndSpotlights({
  spotColor,
  reducedMotion,
  highQuality,
}: {
  spotColor: string;
  reducedMotion: boolean;
  highQuality: boolean;
}) {
  const sweepLeftRef = useRef<THREE.Group>(null);
  const sweepRightRef = useRef<THREE.Group>(null);

  useFrame((rootState) => {
    if (reducedMotion) return;
    const t = rootState.clock.elapsedTime;
    if (sweepLeftRef.current) {
      sweepLeftRef.current.rotation.z = Math.sin(t * 0.55) * 0.24;
      sweepLeftRef.current.rotation.x = Math.cos(t * 0.42) * 0.12;
    }
    if (sweepRightRef.current) {
      sweepRightRef.current.rotation.z = -Math.sin(t * 0.55) * 0.24;
      sweepRightRef.current.rotation.x = Math.cos(t * 0.42) * 0.12;
    }
  });

  return (
    <group>
      {/* Overhead Circular Vaulted Truss Ring */}
      <group position={[0, 9.6, -0.5]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[12.5, 0.16, 12, 64]} />
          <meshStandardMaterial color="#0A101C" metalness={0.85} roughness={0.3} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[7.2, 0.12, 10, 48]} />
          <meshStandardMaterial color="#0E1726" metalness={0.85} roughness={0.3} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const ang = (i / 6) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.cos(ang) * 9.8, 0, Math.sin(ang) * 9.8]}
              rotation={[0, -ang, 0]}
            >
              <boxGeometry args={[5.4, 0.14, 0.14]} />
              <meshStandardMaterial color="#0A101C" metalness={0.85} roughness={0.32} />
            </mesh>
          );
        })}
      </group>

      {/* Center Stage Key Volumetric SpotLight */}
      {highQuality ? (
        <SpotLight
          position={[0, 10.5, 1.5]}
          angle={0.44}
          penumbra={0.65}
          intensity={12}
          distance={26}
          attenuation={7}
          anglePower={5}
          color={spotColor}
          castShadow
        />
      ) : (
        <spotLight
          position={[0, 10.5, 1.5]}
          angle={0.44}
          penumbra={0.65}
          intensity={140}
          distance={28}
          color={spotColor}
        />
      )}

      {/* Sweeping Left & Right Auditorium Spotlights */}
      <group ref={sweepLeftRef} position={[-6.5, 9.5, -1.0]}>
        {highQuality ? (
          <SpotLight
            position={[0, 0, 0]}
            angle={0.34}
            penumbra={0.7}
            intensity={8}
            distance={24}
            attenuation={6}
            anglePower={4.5}
            color="#38BDF8"
          />
        ) : (
          <spotLight position={[0, 0, 0]} angle={0.38} penumbra={0.7} intensity={85} distance={24} color="#38BDF8" />
        )}
      </group>
      <group ref={sweepRightRef} position={[6.5, 9.5, -1.0]}>
        {highQuality ? (
          <SpotLight
            position={[0, 0, 0]}
            angle={0.34}
            penumbra={0.7}
            intensity={8}
            distance={24}
            attenuation={6}
            anglePower={4.5}
            color={spotColor}
          />
        ) : (
          <spotLight position={[0, 0, 0]} angle={0.38} penumbra={0.7} intensity={85} distance={24} color={spotColor} />
        )}
      </group>
    </group>
  );
}

/**
 * Smooth Broadcast Camera Director (CameraRig):
 * - 'wide' (TV Director): gently orbits auditorium, dollies toward Stage Jumbotron on new lot,
 *   pans to any bidding Franchise Table, and pulls back dramatically on Gavel Slam + micro-shake.
 * - 'stage': Stage Close-Up on Jumbotron & Gavel.
 * - 'my_team': Frames user's franchise desk.
 * - 'orbit': Free OrbitControls with clamped polar angle above floor.
 */
function BroadcastCameraRig({
  cameraMode,
  placements,
  myTeamId,
  activeBidTeamId,
  lastBidId,
  lotOpenedAt,
  lastOutcomeTs,
  reducedMotion,
}: {
  cameraMode: CameraViewMode;
  placements: DeskPlacement[];
  myTeamId: string | null;
  activeBidTeamId: string | null;
  lastBidId: string | null;
  lotOpenedAt: number | null;
  lastOutcomeTs: number | null;
  reducedMotion: boolean;
}) {
  const focusBidUntilRef = useRef(0);
  const focusStageUntilRef = useRef(0);
  const shakeUntilRef = useRef(0);
  const lookAtRef = useRef(new THREE.Vector3(0, 2.2, -1.2));
  const prevBidIdRef = useRef<string | null>(lastBidId);
  const prevLotOpenedRef = useRef<number | null>(lotOpenedAt);
  const prevOutcomeTsRef = useRef<number | null>(lastOutcomeTs);

  useEffect(() => {
    if (lastBidId && lastBidId !== prevBidIdRef.current) {
      prevBidIdRef.current = lastBidId;
      focusBidUntilRef.current = performance.now() + 2400;
    }
  }, [lastBidId]);

  useEffect(() => {
    if (lotOpenedAt && lotOpenedAt !== prevLotOpenedRef.current) {
      prevLotOpenedRef.current = lotOpenedAt;
      focusStageUntilRef.current = performance.now() + 2600;
    }
  }, [lotOpenedAt]);

  useEffect(() => {
    if (lastOutcomeTs && lastOutcomeTs !== prevOutcomeTsRef.current) {
      prevOutcomeTsRef.current = lastOutcomeTs;
      shakeUntilRef.current = performance.now() + 480;
    }
  }, [lastOutcomeTs]);

  useFrame(({ camera, clock }, rawDelta) => {
    if (cameraMode === 'orbit') return;
    const dt = Math.min(rawDelta, 0.05);
    const nowMs = performance.now();
    const t = clock.elapsedTime;

    if (cameraMode === 'stage') {
      _camTargetPos.set(Math.sin(t * 0.25) * 0.65, 2.75, 5.2);
      _camTargetLook.set(0, 3.1, -4.6);
    } else if (cameraMode === 'my_team' && myTeamId) {
      const myDesk = placements.find((p) => p.team.id === myTeamId);
      if (myDesk) {
        const len = Math.hypot(myDesk.x, myDesk.z) || 1;
        const nx = myDesk.x / len;
        const nz = myDesk.z / len;
        // Place camera inside the arena looking directly toward the user's franchise desk
        _camTargetPos.set(myDesk.x - nx * 4.4, myDesk.y + 2.35, myDesk.z - nz * 4.4);
        _camTargetLook.set(myDesk.x, myDesk.y + 0.95, myDesk.z);
      } else {
        _camTargetPos.set(0, 5.8, 16.0);
        _camTargetLook.set(0, 2.2, -1.0);
      }
    } else {
      // TV Director Auto Choreography
      if (nowMs < shakeUntilRef.current) {
        // Hero Gavel Slam pullback angle
        _camTargetPos.set(2.4, 4.9, 13.8);
        _camTargetLook.set(0, 2.4, -2.5);
      } else if (activeBidTeamId && nowMs < focusBidUntilRef.current) {
        const desk = placements.find((p) => p.team.id === activeBidTeamId);
        if (desk) {
          const len = Math.hypot(desk.x, desk.z) || 1;
          const nx = desk.x / len;
          const nz = desk.z / len;
          _camTargetPos.set(desk.x - nx * 4.9 + 0.6, desk.y + 2.55, desk.z - nz * 4.9);
          _camTargetLook.set(desk.x, desk.y + 1.15, desk.z);
        } else {
          _camTargetPos.set(0, 5.8, 16.4);
          _camTargetLook.set(0, 2.3, -1.2);
        }
      } else if (nowMs < focusStageUntilRef.current) {
        // New player dolly-in to Stage Jumbotron
        _camTargetPos.set(Math.sin(t * 0.4) * 0.9, 3.05, 6.9);
        _camTargetLook.set(0, 3.3, -5.2);
      } else {
        // Gentle broadcast auditorium wide orbit
        const swayX = reducedMotion ? 0 : Math.sin(t * 0.16) * 4.2;
        const swayZ = reducedMotion ? 16.4 : 16.0 + Math.cos(t * 0.16) * 0.9;
        _camTargetPos.set(swayX, 5.65, swayZ);
        _camTargetLook.set(0, 2.35, -1.4);
      }
    }

    if (nowMs < shakeUntilRef.current && !reducedMotion) {
      const mag = ((shakeUntilRef.current - nowMs) / 480) * 0.16;
      _camTargetPos.x += (Math.random() - 0.5) * mag;
      _camTargetPos.y += (Math.random() - 0.5) * mag;
    }

    if (reducedMotion) {
      camera.position.copy(_camTargetPos);
      lookAtRef.current.copy(_camTargetLook);
    } else {
      const smooth = 1 - Math.exp(-3.4 * dt);
      camera.position.lerp(_camTargetPos, smooth);
      lookAtRef.current.lerp(_camTargetLook, smooth);
    }
    camera.lookAt(lookAtRef.current);
  });

  return null;
}

/**
 * Main 3D Scene Contents inside R3F <Canvas>.
 */
function AuditoriumScene({
  state,
  myTeamId,
  cameraMode,
  graphicsQuality,
  remainingSec,
  reducedMotion,
  isSoftwareGl,
}: AuctionArena3DProps & { isSoftwareGl: boolean }) {
  const highQuality = graphicsQuality === 'high' && !isSoftwareGl;
  const placements = useMemo(() => computeAmphitheaterLayout(state.teams), [state.teams]);

  const latestBid = state.currentLot?.bidHistory[0] ?? null;
  const activeBidTeamId = state.currentLot?.leadingTeamId ?? null;
  const [recentBidTeamId, setRecentBidTeamId] = useState<string | null>(null);
  const [recentBidAmount, setRecentBidAmount] = useState<number | null>(null);
  const lastSeenBidIdRef = useRef<string | null>(latestBid?.id ?? null);

  useEffect(() => {
    if (latestBid && latestBid.id !== lastSeenBidIdRef.current) {
      lastSeenBidIdRef.current = latestBid.id;
      setRecentBidTeamId(latestBid.teamId);
      setRecentBidAmount(latestBid.amount);
      const t = window.setTimeout(() => {
        setRecentBidTeamId(null);
        setRecentBidAmount(null);
      }, 2400);
      return () => window.clearTimeout(t);
    }
  }, [latestBid]);

  const spotColor = useMemo(() => {
    if (state.phase === 'RTM' && state.rtmState) return state.rtmState.rtmTeamColor;
    if (state.phase === 'LOT_RESULT' && state.lastOutcome?.status === 'SOLD') {
      return state.lastOutcome.winningTeamColor || '#34D399';
    }
    if (activeBidTeamId) {
      return state.teams.find((t) => t.id === activeBidTeamId)?.color || '#F59E0B';
    }
    return '#E2E8F0';
  }, [state.phase, state.rtmState, state.lastOutcome, state.teams, activeBidTeamId]);

  return (
    <>
      <color attach="background" args={['#060913']} />
      <fog attach="fog" args={['#060913', 18, 44]} />

      {/* Self-Contained Studio Softbox Environment (no external CDN fetch) */}
      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#FFF7ED"
          scale={[12, 4, 1]}
          position={[0, 10, 4]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#38BDF8"
          scale={[10, 3, 1]}
          position={[-10, 6, -4]}
          rotation={[0, Math.PI / 3, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#F59E0B"
          scale={[10, 3, 1]}
          position={[10, 6, -4]}
          rotation={[0, -Math.PI / 3, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.4}
          color="#93C5FD"
          scale={[14, 14, 1]}
          position={[0, 12, -2]}
          rotation={[Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Balanced Warm/Cool Studio Rig */}
      <hemisphereLight args={['#93C5FD', '#090D16', 0.65]} />
      <directionalLight
        position={[7, 13, 9]}
        intensity={1.45}
        color="#FFF5E6"
        castShadow={highQuality}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-9, 8, -7]} intensity={0.7} color="#38BDF8" />

      {/* Vaulted Ceiling Truss & Sweeping Volumetric Spotlights */}
      <AuditoriumTrussAndSpotlights
        spotColor={spotColor}
        reducedMotion={reducedMotion}
        highQuality={highQuality}
      />

      {/* Glossy Reflective Obsidian Arena Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <circleGeometry args={[28, 72]} />
        {isSoftwareGl ? (
          <meshStandardMaterial color="#080C16" roughness={0.32} metalness={0.62} />
        ) : (
          <MeshReflectorMaterial
            blur={highQuality ? [300, 80] : [0, 0]}
            resolution={highQuality ? 512 : 128}
            mixBlur={highQuality ? 0.85 : 0.35}
            mixStrength={highQuality ? 1.35 : 0.65}
            roughness={0.32}
            depthScale={1.0}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#070B14"
            metalness={0.68}
            mirror={0.45}
          />
        )}
      </mesh>

      {/* Subtle Gold & Royal-Blue Concentric Floor Inlays (offset on Y to prevent Z-fighting) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, -0.4]}>
        <ringGeometry args={[4.4, 4.54, 64]} />
        <meshStandardMaterial
          color="#D4AF37"
          emissive="#D4AF37"
          emissiveIntensity={0.85}
          metalness={0.85}
          roughness={0.2}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, -0.4]}>
        <ringGeometry args={[6.4, 6.56, 64]} />
        <meshStandardMaterial
          color="#1D4ED8"
          emissive="#2563EB"
          emissiveIntensity={1.1}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, -0.4]}>
        <ringGeometry args={[9.75, 9.88, 64]} />
        <meshStandardMaterial color="#D4AF37" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Subtle Obsidian Auditorium Perimeter Wall */}
      <mesh position={[0, 5.5, 0]}>
        <cylinderGeometry args={[24, 24, 12, 48, 1, true]} />
        <meshStandardMaterial color="#060912" roughness={0.85} metalness={0.15} side={THREE.BackSide} />
      </mesh>

      {/* Curved Broadcast LED Jumbotron */}
      <CurvedJumbotron state={state} remainingSec={remainingSec} />

      {/* Hero Dais, Walnut Desk, Lathed Gavel & Sparkles */}
      <AuctioneerHeroStage
        state={state}
        remainingSec={remainingSec}
        reducedMotion={reducedMotion}
      />

      {/* 10-Franchise Amphitheater Semi-Circle Broadcast Desks */}
      {placements.map((placement) => (
        <FranchiseBroadcastDesk
          key={placement.team.id}
          placement={placement}
          isLeading={activeBidTeamId === placement.team.id}
          isMyTeam={myTeamId === placement.team.id}
          justBid={recentBidTeamId === placement.team.id}
          lastBidAmount={recentBidTeamId === placement.team.id ? recentBidAmount : null}
          reducedMotion={reducedMotion}
        />
      ))}

      {/* Smooth TV Director Camera Choreography */}
      <BroadcastCameraRig
        cameraMode={cameraMode}
        placements={placements}
        myTeamId={myTeamId}
        activeBidTeamId={activeBidTeamId}
        lastBidId={latestBid?.id ?? null}
        lotOpenedAt={state.currentLot?.openedAt ?? null}
        lastOutcomeTs={state.lastOutcome?.timestamp ?? null}
        reducedMotion={reducedMotion}
      />

      {/* Free Orbit Mode with Polar Clamp */}
      {cameraMode === 'orbit' && (
        <OrbitControls
          enableDamping={!isSoftwareGl}
          dampingFactor={0.07}
          minDistance={5}
          maxDistance={23}
          minPolarAngle={0.2}
          maxPolarAngle={Math.PI / 2 - 0.08}
          target={[0, 2.2, -1.2]}
        />
      )}

      {/* Broadcast Bloom & Vignette Post-Processing on High Quality Hardware GPUs */}
      {highQuality && (
        <EffectComposer multisampling={0}>
          <Bloom
            intensity={0.6}
            luminanceThreshold={0.85}
            luminanceSmoothing={0.25}
            mipmapBlur
          />
          <Vignette eskil={false} offset={0.22} darkness={0.52} />
        </EffectComposer>
      )}
    </>
  );
}

function Arena2DFallback({ state }: { state: AuctionRoomState }) {
  const lot = state.currentLot;
  const leader = lot?.leadingTeamId
    ? state.teams.find((t) => t.id === lot.leadingTeamId) ?? null
    : null;

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[#090F1A] p-6 text-center space-y-3">
      <div className="text-xs font-bold uppercase tracking-widest text-[#5B91A3]">
        IPL Broadcast Stage · {state.config.auctionFormat.toUpperCase()}
      </div>
      <div className="font-display text-2xl font-extrabold text-[#CFEAE0]">
        {lot ? lot.player.name : state.lastOutcome ? state.lastOutcome.player.name : 'Auction Stage Ready'}
      </div>
      <div className="text-sm font-mono-num text-[#CFEAE0]/80">
        {lot
          ? `${lot.currentBid > 0 ? formatLakhsCompact(lot.currentBid) : formatLakhs(lot.player.basePrice)}${leader ? ` · ${leader.shortCode}` : ''}`
          : 'Live Auditorium'}
      </div>
    </div>
  );
}

export function AuctionArena3D(props: AuctionArena3DProps) {
  const [glInfo] = useState(() => detectSoftwareWebGL());
  const [contextLost, setContextLost] = useState(false);

  if (!glInfo.supported || contextLost) {
    return <Arena2DFallback state={props.state} />;
  }

  const highQuality = props.graphicsQuality === 'high' && !glInfo.isSoftware;

  return (
    <ArenaErrorBoundary fallback={<Arena2DFallback state={props.state} />}>
      <Canvas
        shadows={highQuality}
        dpr={glInfo.isSoftware ? 1 : props.graphicsQuality === 'high' ? [1, 2] : [1, 1.25]}
        camera={{ position: [0, 5.65, 16.0], fov: 44, near: 0.2, far: 110 }}
        gl={{
          antialias: highQuality,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          const dom = gl.domElement;
          dom.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          dom.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <AuditoriumScene {...props} isSoftwareGl={glInfo.isSoftware} />
      </Canvas>
    </ArenaErrorBoundary>
  );
}
