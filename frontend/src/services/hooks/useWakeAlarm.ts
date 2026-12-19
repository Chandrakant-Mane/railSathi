'use client';

import { useEffect } from 'react';
import { sensorAlarmService } from '@/services/impl/SensorAlarmServiceImpl';

export function useWakeAlarm(active: boolean, acknowledged: boolean): void {
  useEffect(() => {
    if (!active || acknowledged) {
      sensorAlarmService.stopAlarmEffects();
      void sensorAlarmService.releaseWakeLock();
      return;
    }

    void sensorAlarmService.requestWakeLock();
    sensorAlarmService.triggerAlarmVibrationAndSound();
    return () => {
      sensorAlarmService.stopAlarmEffects();
      void sensorAlarmService.releaseWakeLock();
    };
  }, [active, acknowledged]);
}
