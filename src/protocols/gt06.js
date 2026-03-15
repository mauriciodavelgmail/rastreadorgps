/**
 * Parser do Protocolo GT06 (Concox)
 * Decodifica pacotes binários do rastreador GT06/GT06N
 */

const PROTOCOL_NUMBERS = {
  0x01: 'login',
  0x08: 'heartbeat',
  0x10: 'gps_lbs_merged',
  0x12: 'gps',
  0x13: 'status',
  0x15: 'string',
  0x16: 'gps_lbs_status',
  0x17: 'lbs_phone',
  0x18: 'lbs_extend',
  0x19: 'lbs_status',
  0x1A: 'gps_phone',
  0x26: 'alarm',
  0x27: 'alarm_2',
  0x80: 'online_command',
  0x81: 'online_command_response'
};

class GT06Parser {
  /**
   * Analisa um buffer recebido do rastreador GT06
   */
  static parse(buffer) {
    const packets = [];
    let offset = 0;

    while (offset < buffer.length - 4) {
      // Buscar start bits (0x78 0x78 ou 0x79 0x79)
      if (buffer[offset] === 0x78 && buffer[offset + 1] === 0x78) {
        const length = buffer[offset + 2];
        const totalLen = length + 5; // 2 start + 1 len + data + 2 stop
        if (offset + totalLen <= buffer.length) {
          const packet = buffer.slice(offset, offset + totalLen);
          const parsed = this._parsePacket(packet, false);
          if (parsed) packets.push(parsed);
          offset += totalLen;
        } else {
          break;
        }
      } else if (buffer[offset] === 0x79 && buffer[offset + 1] === 0x79) {
        const length = buffer.readUInt16BE(offset + 2);
        const totalLen = length + 6; // 2 start + 2 len + data + 2 stop
        if (offset + totalLen <= buffer.length) {
          const packet = buffer.slice(offset, offset + totalLen);
          const parsed = this._parsePacket(packet, true);
          if (parsed) packets.push(parsed);
          offset += totalLen;
        } else {
          break;
        }
      } else {
        offset++;
      }
    }

    return packets;
  }

  static _parsePacket(buffer, isLong) {
    const headerOffset = isLong ? 4 : 3;
    const protocolNumber = buffer[headerOffset];
    const type = PROTOCOL_NUMBERS[protocolNumber] || 'unknown';

    const result = {
      type,
      protocolNumber,
      raw: buffer.toString('hex')
    };

    // Extrair serial number (2 bytes antes do stop)
    const stopIndex = buffer.length - 2;
    result.serialNumber = buffer.readUInt16BE(stopIndex - 2);

    switch (type) {
      case 'login':
        return { ...result, ...this._parseLogin(buffer, headerOffset) };
      case 'heartbeat':
        return { ...result, ...this._parseHeartbeat(buffer, headerOffset) };
      case 'gps':
      case 'gps_lbs_merged':
        return { ...result, ...this._parseGPS(buffer, headerOffset) };
      case 'gps_lbs_status':
        return { ...result, ...this._parseGPSLBSStatus(buffer, headerOffset) };
      case 'alarm':
      case 'alarm_2':
        return { ...result, ...this._parseAlarm(buffer, headerOffset) };
      case 'status':
        return { ...result, ...this._parseStatus(buffer, headerOffset) };
      default:
        return result;
    }
  }

  /**
   * Pacote Login (0x01) - Contém IMEI do dispositivo
   */
  static _parseLogin(buffer, offset) {
    const dataStart = offset + 1;
    // IMEI: 8 bytes em BCD
    const imeiBytes = buffer.slice(dataStart, dataStart + 8);
    const imei = this._bcdToString(imeiBytes).slice(1); // Remove primeiro dígito (padding)

    return { imei };
  }

  /**
   * Pacote Heartbeat (0x08)
   */
  static _parseHeartbeat(buffer, offset) {
    const dataStart = offset + 1;
    const terminalInfo = buffer[dataStart];
    const batteryVoltage = buffer[dataStart + 1];
    const gsmSignal = buffer[dataStart + 2];

    return {
      batteryLevel: this._batteryVoltageToPercent(batteryVoltage),
      gsmSignal,
      charging: !!(terminalInfo & 0x08),
      ignition: !!(terminalInfo & 0x40),
      gpsTracking: !!(terminalInfo & 0x02)
    };
  }

  /**
   * Pacote GPS (0x12)
   */
  static _parseGPS(buffer, offset) {
    const dataStart = offset + 1;
    return this._extractGPSData(buffer, dataStart);
  }

  /**
   * Pacote GPS + LBS + Status (0x16)
   */
  static _parseGPSLBSStatus(buffer, offset) {
    const dataStart = offset + 1;
    const gps = this._extractGPSData(buffer, dataStart);

    // LBS data vem depois do GPS (12 bytes)
    const lbsStart = dataStart + 12;
    // Status vem depois do LBS
    const statusStart = lbsStart + 9;

    let status = {};
    if (statusStart + 3 <= buffer.length - 6) {
      const terminalInfo = buffer[statusStart];
      const batteryVoltage = buffer[statusStart + 1];
      const gsmSignal = buffer[statusStart + 2];

      status = {
        batteryLevel: this._batteryVoltageToPercent(batteryVoltage),
        gsmSignal,
        charging: !!(terminalInfo & 0x08),
        ignition: !!(terminalInfo & 0x40)
      };
    }

    return { ...gps, ...status };
  }

  /**
   * Pacote de Alarme (0x26)
   */
  static _parseAlarm(buffer, offset) {
    const dataStart = offset + 1;
    const gps = this._extractGPSData(buffer, dataStart);

    // LBS + status + alarm data
    const alarmStart = dataStart + 12 + 9 + 3;
    let alarmType = 'unknown';

    if (alarmStart < buffer.length - 4) {
      const alarmByte = buffer[alarmStart];
      const alarmTypes = {
        0x00: 'normal',
        0x01: 'sos',
        0x02: 'power_cut',
        0x03: 'vibration',
        0x04: 'geofence_enter',
        0x05: 'geofence_exit',
        0x06: 'overspeed',
        0x09: 'displacement',
        0x0A: 'low_battery'
      };
      alarmType = alarmTypes[alarmByte] || 'unknown';
    }

    return { ...gps, alarmType };
  }

  /**
   * Pacote de Status (0x13)
   */
  static _parseStatus(buffer, offset) {
    const dataStart = offset + 1;
    const terminalInfo = buffer[dataStart];
    const batteryVoltage = buffer[dataStart + 1];
    const gsmSignal = buffer[dataStart + 2];

    return {
      batteryLevel: this._batteryVoltageToPercent(batteryVoltage),
      gsmSignal,
      charging: !!(terminalInfo & 0x08),
      ignition: !!(terminalInfo & 0x40)
    };
  }

  /**
   * Extrai dados GPS de um buffer a partir de um offset
   */
  static _extractGPSData(buffer, start) {
    // Timestamp: 6 bytes (YY MM DD HH MM SS)
    const year = 2000 + buffer[start];
    const month = buffer[start + 1];
    const day = buffer[start + 2];
    const hour = buffer[start + 3];
    const minute = buffer[start + 4];
    const second = buffer[start + 5];

    const timestamp = new Date(Date.UTC(year, month - 1, day, hour, minute, second));

    // Satellites e length info
    const satInfo = buffer[start + 6];
    const satellites = satInfo >> 4;

    // Latitude: 4 bytes (em minutos * 30000)
    const latRaw = buffer.readUInt32BE(start + 7);
    let latitude = latRaw / 30000.0 / 60.0;

    // Longitude: 4 bytes (em minutos * 30000)
    const lngRaw = buffer.readUInt32BE(start + 11);
    let longitude = lngRaw / 30000.0 / 60.0;

    // Speed: 1 byte (km/h)
    const speed = buffer[start + 15];

    // Course e flags: 2 bytes
    const courseFlags = buffer.readUInt16BE(start + 16);
    const course = courseFlags & 0x03FF;
    const isGpsValid = !!(courseFlags & 0x1000);
    const isWestLng = !(courseFlags & 0x0800);
    const isSouthLat = !(courseFlags & 0x0400);

    if (isSouthLat) latitude = -latitude;
    if (isWestLng) longitude = -longitude;

    return {
      timestamp,
      latitude,
      longitude,
      speed,
      course,
      satellites,
      gpsValid: isGpsValid
    };
  }

  /**
   * Cria resposta para pacote login
   */
  static createLoginResponse(serialNumber) {
    return this._createResponse(0x01, serialNumber);
  }

  /**
   * Cria resposta para pacote heartbeat
   */
  static createHeartbeatResponse(serialNumber) {
    return this._createResponse(0x08, serialNumber);
  }

  /**
   * Cria resposta genérica
   */
  static _createResponse(protocolNumber, serialNumber) {
    const buf = Buffer.alloc(10);
    buf[0] = 0x78;
    buf[1] = 0x78;
    buf[2] = 0x05; // length
    buf[3] = protocolNumber;
    buf.writeUInt16BE(serialNumber, 4);
    // CRC16 (ITU)
    const crc = this._crc16(buf.slice(2, 6));
    buf.writeUInt16BE(crc, 6);
    buf[8] = 0x0D;
    buf[9] = 0x0A;
    return buf;
  }

  /**
   * CRC16-ITU (X.25)
   */
  static _crc16(buffer) {
    let crc = 0xFFFF;
    for (let i = 0; i < buffer.length; i++) {
      crc ^= buffer[i];
      for (let j = 0; j < 8; j++) {
        if (crc & 1) {
          crc = (crc >> 1) ^ 0x8408;
        } else {
          crc >>= 1;
        }
      }
    }
    return crc ^ 0xFFFF;
  }

  /**
   * Converte bytes BCD para string
   */
  static _bcdToString(buffer) {
    let result = '';
    for (let i = 0; i < buffer.length; i++) {
      result += ((buffer[i] >> 4) & 0x0F).toString(16);
      result += (buffer[i] & 0x0F).toString(16);
    }
    return result;
  }

  /**
   * Converte voltage level para porcentagem de bateria
   */
  static _batteryVoltageToPercent(voltage) {
    const levels = {
      0x00: 0, 0x01: 10, 0x02: 20, 0x03: 40,
      0x04: 60, 0x05: 80, 0x06: 100
    };
    return levels[voltage] ?? voltage;
  }
}

module.exports = GT06Parser;
