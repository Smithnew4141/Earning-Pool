import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileImage,
  IdCard,
  KeyRound,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { WORLD_CURRENCIES } from '../lib/globalPayments';
import type {
  P2PKycDocumentType,
  P2PKycDocuments,
  P2PSecurityProfile,
} from '../types/platform';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

interface P2PProfileKycProps {
  uid: string | null;
  displayName: string;
  security: P2PSecurityProfile | null;
  pending2FaSecret: string;
  busy: string | null;
  getAuthHeader: () => Promise<Record<string, string>>;
  onSecurityAction: (payload: Record<string, unknown>, okMsg: string) => Promise<void>;
  onProfileUpdated: (next: P2PSecurityProfile) => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
}

export function P2PProfileKyc({
  uid,
  displayName,
  security,
  pending2FaSecret,
  busy,
  getAuthHeader,
  onSecurityAction,
  onProfileUpdated,
  onRequireAuth,
  onNotify,
}: P2PProfileKycProps) {
  const countryOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ country: string; code: string }> = [];
    for (const c of WORLD_CURRENCIES) {
      if (c.region === 'Crypto' || seen.has(c.country)) continue;
      seen.add(c.country);
      list.push({ country: c.country, code: c.code });
    }
    return list.sort((a, b) => a.country.localeCompare(b.country));
  }, []);

  // P2P Profile fields
  const [nickname, setNickname] = useState(displayName || '');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('Bangladesh');
  const [defaultFiat, setDefaultFiat] = useState('BDT');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [address, setAddress] = useState('');
  const [antiPhishingCode, setAntiPhishingCode] = useState('');
  const [kycFullName, setKycFullName] = useState('');
  const [linkedAccountName, setLinkedAccountName] = useState('');

  // Document Verification (KYC) fields
  const [docType, setDocType] = useState<P2PKycDocumentType>('NATIONAL_ID');
  const [docNumber, setDocNumber] = useState('');
  const [idFrontUrl, setIdFrontUrl] = useState('');
  const [idFrontName, setIdFrontName] = useState('');
  const [idBackUrl, setIdBackUrl] = useState('');
  const [idBackName, setIdBackName] = useState('');
  const [selfieUrl, setSelfieUrl] = useState('');
  const [selfieName, setSelfieName] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [submittedAt, setSubmittedAt] = useState('');

  // Live camera selfie capture modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // 2FA input
  const [totpVerifyInput, setTotpVerifyInput] = useState('');

  // Sync profile fields from server security object
  useEffect(() => {
    if (!security) return;
    setNickname((prev) => security.p2pNickname || prev || displayName || '');
    if (security.bio !== undefined) setBio(security.bio || '');
    if (security.country) setCountry(security.country);
    if (security.defaultFiatCurrency) setDefaultFiat(security.defaultFiatCurrency);
    if (security.dateOfBirth) setDateOfBirth(security.dateOfBirth);
    if (security.address) setAddress(security.address);
    setAntiPhishingCode(security.antiPhishingCode || '');
    setKycFullName(security.kycFullName || '');
    setLinkedAccountName(security.linkedAccountName || '');
    if (security.idDocType) setDocType(security.idDocType);
  }, [security, displayName]);

  // Fetch caller's own submitted KYC documents (owner-only endpoint)
  const loadOwnKycDocs = useCallback(async () => {
    if (!uid) return;
    const headers = await getAuthHeader();
    if (!headers.Authorization) return;
    setLoadingDocs(true);
    try {
      const res = await fetch('/api/p2p/kyc/me', { headers });
      if (!res.ok) return;
      const json = (await res.json()) as {
        security?: P2PSecurityProfile;
        documents?: P2PKycDocuments | null;
      };
      if (json.security) onProfileUpdated(json.security);
      if (json.documents) {
        setDocType(json.documents.idDocType);
        setDocNumber(json.documents.idDocNumber || '');
        setIdFrontUrl(json.documents.idFrontUrl || '');
        setIdFrontName(json.documents.idFrontName || '');
        setIdBackUrl(json.documents.idBackUrl || '');
        setIdBackName(json.documents.idBackName || '');
        setSelfieUrl(json.documents.selfieUrl || '');
        setSelfieName(json.documents.selfieName || '');
        setSubmittedAt(json.documents.submittedAt || '');
        setDeclarationAccepted(true);
      }
    } finally {
      setLoadingDocs(false);
    }
  }, [uid, getAuthHeader, onProfileUpdated]);

  useEffect(() => {
    void loadOwnKycDocs();
  }, [loadOwnKycDocs]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const openSelfieCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('err', 'Camera is not supported on this browser. Please upload a selfie image instead.');
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setCameraError('Could not access camera. Please allow permission or upload a selfie file.');
    }
  };

  const captureSelfieFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      onNotify('err', 'Camera preview is not ready yet.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setSelfieUrl(dataUrl);
    setSelfieName(`liveness_selfie_${Date.now()}.jpg`);
    stopCamera();
    onNotify('ok', 'Live selfie captured successfully.');
  };

  const handleImageFile = (
    file: File | null,
    onLoaded: (url: string, name: string) => void
  ) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('err', 'Only PNG, JPEG, or WEBP images are allowed.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotify('err', 'Image size must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const isNameMatchedLive =
    Boolean(kycFullName.trim()) &&
    Boolean(linkedAccountName.trim()) &&
    norm(kycFullName) === norm(linkedAccountName);

  const handleSaveProfileOnly = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    await onSecurityAction(
      {
        action: 'update_profile',
        p2pNickname: nickname,
        bio,
        country,
        defaultFiatCurrency: defaultFiat,
        dateOfBirth,
        address,
        antiPhishingCode,
        kycFullName,
        linkedAccountName,
      },
      'P2P profile saved successfully.'
    );
  };

  const handleSubmitFullKyc = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    if (!nickname.trim() || nickname.trim().length < 2) {
      onNotify('err', 'Enter a P2P Nickname (at least 2 characters).');
      return;
    }
    if (!kycFullName.trim() || !linkedAccountName.trim()) {
      onNotify('err', 'Legal full name and linked payment account name are required.');
      return;
    }
    if (!dateOfBirth) {
      onNotify('err', 'Please select your Date of Birth.');
      return;
    }
    if (!address.trim() || address.trim().length < 5) {
      onNotify('err', 'Please enter your residential address / city.');
      return;
    }
    if (!docNumber.trim() || docNumber.trim().length < 4) {
      onNotify('err', 'Please enter a valid ID document number.');
      return;
    }
    if (!idFrontUrl) {
      onNotify('err', 'Please upload the front image of your ID document.');
      return;
    }
    if (docType !== 'PASSPORT' && !idBackUrl) {
      onNotify('err', 'Please upload the back image of your National ID / Driver\'s License.');
      return;
    }
    if (!selfieUrl) {
      onNotify('err', 'Please capture or upload a live selfie holding your ID document.');
      return;
    }
    if (!declarationAccepted) {
      onNotify('err', 'Please confirm the identity & AML accuracy declaration.');
      return;
    }

    setSubmittingKyc(true);
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/p2p/kyc/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          p2pNickname: nickname.trim(),
          bio: bio.trim(),
          country,
          defaultFiatCurrency: defaultFiat,
          dateOfBirth,
          address: address.trim(),
          antiPhishingCode: antiPhishingCode.trim(),
          kycFullName: kycFullName.trim(),
          linkedAccountName: linkedAccountName.trim(),
          idDocType: docType,
          idDocNumber: docNumber.trim(),
          idFrontUrl,
          idFrontName,
          idBackUrl: docType === 'PASSPORT' && !idBackUrl ? '' : idBackUrl,
          idBackName: docType === 'PASSPORT' && !idBackUrl ? '' : idBackName,
          selfieUrl,
          selfieName,
          declarationAccepted,
        }),
      });
      const json = (await res.json()) as {
        security?: P2PSecurityProfile;
        documents?: P2PKycDocuments;
        error?: string;
      };
      if (!res.ok || !json.security) {
        onNotify('err', json.error || 'Could not submit KYC verification.');
        return;
      }
      onProfileUpdated(json.security);
      if (json.documents?.submittedAt) setSubmittedAt(json.documents.submittedAt);
      onNotify('ok', 'P2P Profile created and KYC documents submitted for Admin review.');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const kycStatus = security?.kycStatus || 'UNVERIFIED';
  const step1Done = Boolean(security?.profileCreated);
  const step2Done = Boolean(security?.hasKycDocuments || (idFrontUrl && selfieUrl));
  const step3Done = kycStatus === 'PENDING' || kycStatus === 'VERIFIED';
  const step4Done = kycStatus === 'VERIFIED';

  const kycBadgeClass =
    kycStatus === 'VERIFIED'
      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
      : kycStatus === 'PENDING'
      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
      : kycStatus === 'REJECTED'
      ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
      : 'bg-slate-800 border-slate-700 text-slate-300';

  return (
    <div className="space-y-5">
      {/* P2P Profile Status Header & Verification Stepper */}
      <div className="rounded-2xl bg-[#0F1014] border border-[#C5912C]/45 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FDE047] to-[#B45309] flex items-center justify-center text-slate-950 font-extrabold text-lg shrink-0">
              {(nickname || displayName || 'P').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-white">
                  {security?.p2pNickname || nickname || 'Create Your P2P Profile'}
                </h2>
                {security?.verifiedMerchant && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/50 text-[10px] font-bold text-amber-300">
                    <BadgeCheck className="w-3 h-3" /> Verified Merchant
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${kycBadgeClass}`}>
                  KYC: {kycStatus}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {security?.profileCreated
                  ? `${security.country || country} · ${security.defaultFiatCurrency || defaultFiat} · ${security.completedOrders || 0} completed trades`
                  : 'Complete your P2P trading profile and verify your government ID to unlock full trading limits.'}
              </p>
            </div>
          </div>
          {loadingDocs && (
            <span className="text-[11px] font-mono text-slate-400">Loading verification docs...</span>
          )}
        </div>

        {/* 4-Step Progress Tracker */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {[
            { num: 1, title: 'P2P Profile', done: step1Done },
            { num: 2, title: 'ID & Selfie Docs', done: step2Done },
            { num: 3, title: 'Admin Review', done: step3Done },
            { num: 4, title: 'KYC Verified', done: step4Done },
          ].map((s) => (
            <div
              key={s.num}
              className={`rounded-xl px-3 py-2 border text-xs flex items-center gap-2 ${
                s.done
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#07060A] border-slate-800 text-slate-400'
              }`}
            >
              {s.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : s.num === 3 && kycStatus === 'PENDING' ? (
                <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <span className="w-4 h-4 rounded-full bg-slate-800 text-[10px] font-mono flex items-center justify-center shrink-0">
                  {s.num}
                </span>
              )}
              <span className="font-semibold truncate">{s.title}</span>
            </div>
          ))}
        </div>

        {/* Rejection / Pending / Verified Alerts */}
        {kycStatus === 'REJECTED' && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-600/60 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-rose-100">Verification Rejected — Please Re-submit</strong>
              <span>{security?.kycRejectionReason || 'One or more documents were unclear or did not match your profile.'}</span>
            </div>
          </div>
        )}
        {kycStatus === 'PENDING' && (
          <div className="rounded-xl bg-amber-950/40 border border-amber-500/50 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-amber-100">Documents Submitted — Pending Admin/Moderator Review</strong>
              <span>
                Submitted {submittedAt || security?.kycSubmittedAt ? new Date(submittedAt || security?.kycSubmittedAt || '').toLocaleString() : 'recently'}. You may update and resubmit your documents below if needed.
              </span>
            </div>
          </div>
        )}
        {kycStatus === 'VERIFIED' && (
          <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/50 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Your P2P identity is verified{security?.idDocNumberMasked ? ` (Doc: ${security.idDocNumberMasked})` : ''}. You have full access to P2P Escrow trading.
            </span>
          </div>
        )}
      </div>

      {/* Main Form Grid: Left = Profile Info, Right = Document Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* SECTION A: CREATE / EDIT P2P PROFILE */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-3.5">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#FDE08D]" />
            <span>1. P2P Profile Details</span>
          </h3>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">P2P Nickname (Public Handle) *</label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. DhakaExpressTrader"
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Country *</label>
              <select
                value={country}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  setCountry(nextCountry);
                  const found = countryOptions.find((c) => c.country === nextCountry);
                  if (found) setDefaultFiat(found.code);
                }}
                className="w-full h-9 px-2.5 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                {countryOptions.map((c) => (
                  <option key={c.country} value={c.country}>{c.country}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Default Fiat *</label>
              <input
                type="text"
                value={defaultFiat}
                onChange={(e) => setDefaultFiat(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Legal Full Name (Exact match on ID) *</label>
            <input
              type="text"
              value={kycFullName}
              onChange={(e) => setKycFullName(e.target.value)}
              placeholder="As printed on NID / Passport"
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Linked Bank / Mobile Wallet Account Name *</label>
            <input
              type="text"
              value={linkedAccountName}
              onChange={(e) => setLinkedAccountName(e.target.value)}
              placeholder="Must match Legal Full Name"
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
            <div className="text-[11px] mt-1 flex items-center justify-between">
              <span className="text-slate-500">Strict AML Name Matching</span>
              <span className={isNameMatchedLive ? 'text-emerald-400 font-bold' : 'text-rose-300 font-semibold'}>
                {isNameMatchedLive ? 'Matched ✓' : 'Does Not Match'}
              </span>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Date of Birth *</label>
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Residential Address / City *</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City, Postal Code"
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Anti-Phishing Code (Security)</label>
            <input
              type="text"
              value={antiPhishingCode}
              onChange={(e) => setAntiPhishingCode(e.target.value)}
              placeholder="e.g. SAFE-2026"
              className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Trading Bio / Terms Note</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Fast release, online 9 AM - 11 PM..."
              className="w-full p-2.5 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
            />
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSaveProfileOnly()}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            Save Profile Draft
          </button>
        </div>

        {/* SECTION B: DOCUMENT VERIFICATION (KYC UPLOAD + LIVE SELFIE) */}
        <div className="lg:col-span-7 rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <IdCard className="w-4 h-4 text-emerald-400" />
            <span>2. Identity Document Verification (KYC &amp; Liveness)</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Upload clear photos of your original government ID (PNG, JPEG, or WEBP, max 2 MB each). Files are signature-validated server-side and visible only to you and authorized verification staff.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Document Type *</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as P2PKycDocumentType)}
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs text-white"
              >
                <option value="NATIONAL_ID">National ID Card (NID)</option>
                <option value="PASSPORT">International Passport</option>
                <option value="DRIVERS_LICENSE">Driver&apos;s License</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Document Number *</label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="e.g. 1995123456789"
                className="w-full h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* ID Front Upload */}
            <div className="rounded-xl bg-[#07060A] border border-slate-700 p-3 flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-slate-200">ID Front *</div>
              {idFrontUrl ? (
                <div className="relative">
                  <img
                    src={idFrontUrl}
                    alt="ID Front Preview"
                    className="w-full h-28 object-cover rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => { setIdFrontUrl(''); setIdFrontName(''); }}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-rose-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="h-28 rounded-lg border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-500 text-[10px]">
                  <FileImage className="w-6 h-6 mb-1" />
                  <span>Front side photo</span>
                </div>
              )}
              <label className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{idFrontUrl ? 'Replace Front' : 'Upload Front'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0] || null, (u, n) => {
                    setIdFrontUrl(u);
                    setIdFrontName(n);
                  })}
                />
              </label>
            </div>

            {/* ID Back Upload */}
            <div className="rounded-xl bg-[#07060A] border border-slate-700 p-3 flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-slate-200">
                ID Back {docType === 'PASSPORT' ? '(Optional)' : '*'}
              </div>
              {idBackUrl ? (
                <div className="relative">
                  <img
                    src={idBackUrl}
                    alt="ID Back Preview"
                    className="w-full h-28 object-cover rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => { setIdBackUrl(''); setIdBackName(''); }}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-rose-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="h-28 rounded-lg border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-500 text-[10px]">
                  <FileImage className="w-6 h-6 mb-1" />
                  <span>Back side photo</span>
                </div>
              )}
              <label className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{idBackUrl ? 'Replace Back' : 'Upload Back'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0] || null, (u, n) => {
                    setIdBackUrl(u);
                    setIdBackName(n);
                  })}
                />
              </label>
            </div>

            {/* Liveness Selfie Upload / Camera Capture */}
            <div className="rounded-xl bg-[#07060A] border border-slate-700 p-3 flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-slate-200">Liveness Selfie *</div>
              {selfieUrl ? (
                <div className="relative">
                  <img
                    src={selfieUrl}
                    alt="Liveness Selfie Preview"
                    className="w-full h-28 object-cover rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => { setSelfieUrl(''); setSelfieName(''); }}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-rose-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="h-28 rounded-lg border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-500 text-[10px] text-center px-1">
                  <Camera className="w-6 h-6 mb-1" />
                  <span>Hold ID next to face</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void openSelfieCamera()}
                  className="py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3 h-3" /> Camera
                </button>
                <label className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-white flex items-center justify-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" /> Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleImageFile(e.target.files?.[0] || null, (u, n) => {
                      setSelfieUrl(u);
                      setSelfieName(n);
                    })}
                  />
                </label>
              </div>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-300 bg-[#07060A] border border-slate-800 rounded-xl p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={declarationAccepted}
              onChange={(e) => setDeclarationAccepted(e.target.checked)}
              className="mt-0.5 accent-amber-400"
            />
            <span>
              I confirm that the P2P profile details and uploaded identity documents belong to me, are genuine and unaltered, and match my linked fiat payment account name for AML compliance.
            </span>
          </label>

          <button
            type="button"
            disabled={submittingKyc}
            onClick={() => void handleSubmitFullKyc()}
            className="w-full py-3 rounded-xl bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submittingKyc
                ? 'Validating & Submitting Documents...'
                : kycStatus === 'PENDING' || kycStatus === 'REJECTED'
                ? 'Update Profile & Resubmit Documents'
                : 'Create P2P Profile & Submit Verification'}
            </span>
          </button>
        </div>
      </div>

      {/* SECTION C: TWO-FACTOR AUTHENTICATION (TOTP 2FA) */}
      <div className="rounded-2xl bg-[#0F1014] border border-slate-800 p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-400" />
          <span>3. Two-Factor Authentication (RFC 6238 TOTP 2FA)</span>
        </h3>
        <p className="text-xs text-slate-400">
          Protect escrow fund releases with Google Authenticator, Authy, or any RFC 6238 TOTP app.
        </p>
        {security?.twoFaEnabled ? (
          <div className="space-y-3 max-w-md">
            <div className="rounded-xl bg-emerald-950/40 border border-emerald-700 px-3.5 py-2.5 text-xs text-emerald-300 font-semibold">
              2FA is currently ENABLED on your P2P account.
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={totpVerifyInput}
                onChange={(e) => setTotpVerifyInput(e.target.value)}
                placeholder="6-digit code to disable"
                className="flex-1 h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void onSecurityAction(
                    { action: 'disable_2fa', totpCode: totpVerifyInput },
                    '2FA disabled. Security cooldown applied.'
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Disable 2FA
              </button>
            </div>
          </div>
        ) : pending2FaSecret ? (
          <div className="space-y-3 max-w-md">
            <div className="rounded-xl bg-slate-950 border border-amber-500/40 p-3 text-xs">
              <div className="text-slate-400">Add this secret key to your authenticator app:</div>
              <div className="font-mono font-bold text-[#FDE08D] break-all mt-1 select-all">{pending2FaSecret}</div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={totpVerifyInput}
                onChange={(e) => setTotpVerifyInput(e.target.value)}
                placeholder="Enter 6-digit code"
                className="flex-1 h-9 px-3 rounded-xl bg-[#07060A] border border-slate-700 text-xs font-mono text-white"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void onSecurityAction(
                    { action: 'enable_2fa', totpCode: totpVerifyInput },
                    '2FA enabled successfully!'
                  )
                }
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Verify &amp; Enable
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void onSecurityAction({ action: 'generate_2fa' }, '2FA secret generated. Add it to your authenticator app.')
            }
            className="px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            Setup TOTP 2FA
          </button>
        )}
      </div>

      {/* Live Selfie Camera Modal */}
      {cameraOpen && (
        <div className="ep-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="ep-modal-panel w-full max-w-md max-h-full overflow-y-auto rounded-2xl bg-[#0F1014] border border-[#C5912C]/55 p-4 sm:p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-400" /> Capture Live Selfie Holding ID
              </h4>
              <button type="button" onClick={stopCamera} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {cameraError ? (
              <div className="rounded-xl bg-rose-950/60 border border-rose-700 p-3 text-xs text-rose-200">
                {cameraError}
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full rounded-xl bg-black border border-slate-700 aspect-[4/3] object-cover"
              />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={Boolean(cameraError)}
                onClick={captureSelfieFrame}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-40"
              >
                Take Selfie Snapshot
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
