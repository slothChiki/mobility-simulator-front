import { useEffect, useRef, useState } from 'react';

const API_BASE = 'http://localhost:8080';

type DispatchStatus =
    | 'REQUESTED'
    | 'PROCESSING'
    | 'DISPATCHED'
    | 'WORKER_FAILED'
    | 'FAILED';

interface NearbyVehicle {
    vehicleId: number;
    vehicleNumber: string;
    grade: 'NORMAL' | 'BLUE' | 'BLACK';
    distanceKm: number;
}

interface DispatchCard {
    dispatchId: number;
    passengerId: number;
    passengerName: string;
    status: DispatchStatus;
    vehicleId?: number;
    vehicleNumber?: string;
    lat: number;
    lng: number;
    message?: string;
    nearbyVehicles?: NearbyVehicle[];
}

export default function Home() {
    const [cards, setCards] = useState<DispatchCard[]>([]);
    const [loading, setLoading] = useState(false);
    const sourceRef = useRef<EventSource | null>(null);

    const handleRequest = async () => {
        sourceRef.current?.close();
        sourceRef.current = null;
        setLoading(true);
        setCards([]);

        try {
            const res = await fetch(`${API_BASE}/api/dispatch/mass`, {
                method: 'POST',
            });
            const data = await res.json();

            const newCards: DispatchCard[] = data.data.map((d: any) => ({
                dispatchId: d.dispatchId,
                passengerId: d.passengerId,
                passengerName: d.passengerName,
                status: d.status,
                lat: d.pickupLatitude,
                lng: d.pickupLongitude,
            }));

            setCards(newCards);

            // SSE 단일 연결
            const ids = newCards.map(c => c.dispatchId).join(',');
            const es = new EventSource(
                `${API_BASE}/api/dispatch/stream/batch?dispatchIds=${ids}`
            );

            es.addEventListener('dispatch-status', (e) => {
                const payload = JSON.parse(e.data);

                setCards(prev => {
                    const updated = prev.map(c =>
                        c.dispatchId === payload.dispatchId
                            ? {
                                ...c,
                                status: payload.status,
                                vehicleId: payload.vehicleId,
                                vehicleNumber: payload.vehicleNumber,
                                message: payload.message,
                            }
                            : c
                    );

                    // 모든 카드가 종료 상태면 SSE 닫기
                    const allDone = updated.every(
                        c => c.status === 'DISPATCHED' || c.status === 'FAILED'
                    );
                    if (allDone) es.close();

                    return updated;
                });
            });

            es.onerror = () => es.close();
            sourceRef.current = es;

        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        return () => sourceRef.current?.close();
    }, []);

    return (
        <div style={{ padding: '24px', fontFamily: 'sans-serif', background: '#f8f9fa', minHeight: '100vh' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
                <h1 style={{ margin: 0, fontSize: '20px', color: '#212529' }}>배차 현황판</h1>
                <button
                    onClick={handleRequest}
                    disabled={loading}
                    style={{
                        padding: '8px 20px',
                        background: loading ? '#adb5bd' : '#3182f6',
                        color: 'white',
                        border: 'none',
                        borderRadius: '8px',
                        cursor: loading ? 'not-allowed' : 'pointer',
                        fontSize: '14px',
                        fontWeight: 600,
                    }}
                >
                    {loading ? '요청 중...' : '배차 요청 (10명)'}
                </button>
            </div>

            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '16px',
            }}>
                {cards.map(card => (
                    <div
                        key={card.dispatchId}
                        style={{
                            border: `2px solid ${statusColor(card.status)}`,
                            borderRadius: '12px',
                            padding: '16px',
                            background: 'white',
                            transition: 'all 0.3s',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                            <span style={{ fontWeight: 700, fontSize: '15px', color: '#212529' }}>
                                {card.passengerName}
                            </span>
                            <StatusBadge status={card.status} />
                        </div>

                        <div style={{ fontSize: '12px', color: '#868e96', marginBottom: '6px' }}>
                            📍 {card.lat.toFixed(4)}, {card.lng.toFixed(4)}
                        </div>

                        {card.vehicleNumber && (
                            <div style={{ fontSize: '13px', color: '#212529', marginBottom: '4px', fontWeight: 500 }}>
                                🚕 {card.vehicleNumber}
                            </div>
                        )}

                        {card.message && (
                            <div style={{
                                fontSize: '12px',
                                color: statusColor(card.status),
                                marginTop: '8px',
                                fontWeight: 600,
                            }}>
                                {card.message}
                            </div>
                        )}

                        {card.nearbyVehicles && card.nearbyVehicles.length > 0 && (
                            <div style={{ marginTop: '10px', borderTop: '1px solid #f1f3f5', paddingTop: '8px' }}>
                                <div style={{ fontSize: '11px', color: '#868e96', marginBottom: '4px', fontWeight: 600 }}>
                                    주변 차량 {card.nearbyVehicles.length}대
                                </div>
                                {card.nearbyVehicles.map(v => (
                                    <div key={v.vehicleId} style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        fontSize: '12px',
                                        color: card.vehicleId === v.vehicleId ? '#12b886' : '#495057',
                                        fontWeight: card.vehicleId === v.vehicleId ? 700 : 400,
                                        padding: '2px 0',
                                    }}>
                                        <span>{card.vehicleId === v.vehicleId ? '✅' : '🚗'} {v.vehicleNumber} <GradeBadge grade={v.grade} /></span>
                                        <span>{v.distanceKm}km</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

function StatusBadge({ status }: { status: DispatchStatus }) {
    const label: Record<DispatchStatus, string> = {
        REQUESTED: '요청됨',
        PROCESSING: '처리 중',
        DISPATCHED: '배차 완료',
        WORKER_FAILED: '재시도 중',
        FAILED: '실패',
    };

    return (
        <span style={{
            padding: '3px 10px',
            borderRadius: '20px',
            fontSize: '11px',
            fontWeight: 700,
            background: statusColor(status),
            color: 'white',
        }}>
            {label[status]}
        </span>
    );
}

function GradeBadge({ grade }: { grade: 'NORMAL' | 'BLUE' | 'BLACK' }) {
    const styles: Record<string, { bg: string; label: string }> = {
        NORMAL: { bg: '#868e96', label: 'NORMAL' },
        BLUE:   { bg: '#339af0', label: 'BLUE' },
        BLACK:  { bg: '#212529', label: 'BLACK' },
    };
    const s = styles[grade];
    return (
        <span style={{
            padding: '1px 6px',
            borderRadius: '10px',
            fontSize: '10px',
            fontWeight: 700,
            background: s.bg,
            color: 'white',
        }}>
            {s.label}
        </span>
    );
}

function statusColor(status: DispatchStatus): string {
    switch (status) {
        case 'DISPATCHED': return '#12b886';
        case 'FAILED': return '#fa5252';
        case 'PROCESSING': return '#fd7e14';
        case 'WORKER_FAILED': return '#f59f00';
        default: return '#adb5bd';
    }
}