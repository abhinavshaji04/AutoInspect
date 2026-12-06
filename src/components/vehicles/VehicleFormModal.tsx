import React, { useEffect, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { listCustomers } from '../../services/customerService';
import { uploadVehiclePhoto } from '../../services/photoService';
import { createVehicle, updateVehicle } from '../../services/vehicleService';
import type { Customer, FuelType, TransmissionType, Vehicle, VehicleStatus } from '../../types/models';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';
import { Modal } from '../common/Modal';

interface VehicleFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialVehicle?: Vehicle | null;
}

export const VehicleFormModal: React.FC<VehicleFormModalProps> = ({
  open,
  onClose,
  onSaved,
  initialVehicle,
}) => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [manufacturingYear, setManufacturingYear] = useState<number>(new Date().getFullYear());
  const [fuelType, setFuelType] = useState<FuelType>('PETROL');
  const [transmission, setTransmission] = useState<TransmissionType>('AUTOMATIC');
  const [mileage, setMileage] = useState<number>(0);
  const [customerId, setCustomerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [purchasePrice, setPurchasePrice] = useState<string>('');
  const [vin, setVin] = useState('');
  const [engineNumber, setEngineNumber] = useState('');
  const [registrationValidity, setRegistrationValidity] = useState('');
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicyNumber, setInsurancePolicyNumber] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');
  const [status, setStatus] = useState<VehicleStatus>('ACTIVE');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    listCustomers().then(setCustomers).catch(() => undefined);

    if (initialVehicle) {
      setManufacturer(initialVehicle.manufacturer);
      setModel(initialVehicle.model);
      setRegistrationNumber(initialVehicle.registrationNumber);
      setManufacturingYear(initialVehicle.manufacturingYear);
      setFuelType(initialVehicle.fuelType);
      setTransmission(initialVehicle.transmission);
      setMileage(initialVehicle.mileage);
      setCustomerId(initialVehicle.customerId || '');
      setOwnerName(initialVehicle.ownerName);
      setOwnerContact(initialVehicle.ownerContact);
      setPurchasePrice(initialVehicle.purchasePrice !== undefined ? String(initialVehicle.purchasePrice) : '');
      setVin(initialVehicle.vin);
      setEngineNumber(initialVehicle.engineNumber);
      setRegistrationValidity(initialVehicle.registrationValidity);
      setInsuranceProvider(initialVehicle.insuranceProvider);
      setInsurancePolicyNumber(initialVehicle.insurancePolicyNumber);
      setInsuranceExpiry(initialVehicle.insuranceExpiry);
      setStatus(initialVehicle.status);
      setPhotoUrls(initialVehicle.photoUrls || []);
    } else {
      setManufacturer('');
      setModel('');
      setRegistrationNumber('');
      setManufacturingYear(new Date().getFullYear());
      setFuelType('PETROL');
      setTransmission('AUTOMATIC');
      setMileage(0);
      setCustomerId('');
      setOwnerName('');
      setOwnerContact('');
      setPurchasePrice('');
      setVin('');
      setEngineNumber('');
      setRegistrationValidity('');
      setInsuranceProvider('');
      setInsurancePolicyNumber('');
      setInsuranceExpiry('');
      setStatus('ACTIVE');
      setPhotoUrls([]);
    }
    setError(null);
  }, [open, initialVehicle]);

  const handleCustomerSelect = (selectedId: string) => {
    setCustomerId(selectedId);
    const found = customers.find((c) => c.id === selectedId);
    if (found) {
      setOwnerName(found.fullName);
      setOwnerContact(found.phoneNumber);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    const tempScopeId = initialVehicle?.id || `pending_${Date.now()}`;
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadVehiclePhoto(tempScopeId, file, setUploadProgress);
        uploaded.push(url);
      }
      setPhotoUrls((prev) => [...prev, ...uploaded]);
      showToast('success', 'Photos uploaded', `${uploaded.length} vehicle image(s) stored securely.`);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to upload vehicle photograph.'));
    } finally {
      setUploading(false);
      setUploadProgress(0);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!manufacturer.trim() || !model.trim() || !registrationNumber.trim() || !vin.trim()) {
      setError('Manufacturer, Model, Registration Number, and VIN/Chassis Number are required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        manufacturer: manufacturer.trim(),
        model: model.trim(),
        registrationNumber: registrationNumber.trim().toUpperCase(),
        manufacturingYear: Number(manufacturingYear),
        fuelType,
        transmission,
        mileage: Number(mileage),
        customerId: customerId || '',
        ownerName: ownerName.trim(),
        ownerContact: ownerContact.trim(),
        ...(purchasePrice.trim() !== '' ? { purchasePrice: Number(purchasePrice) } : {}),
        vin: vin.trim().toUpperCase(),
        engineNumber: engineNumber.trim().toUpperCase(),
        registrationValidity,
        insuranceProvider: insuranceProvider.trim(),
        insurancePolicyNumber: insurancePolicyNumber.trim(),
        insuranceExpiry,
        photoUrls,
        status,
      };

      if (initialVehicle) {
        await updateVehicle(initialVehicle.id, payload, profile);
        showToast('success', 'Vehicle updated', `${payload.manufacturer} ${payload.model} saved.`);
      } else {
        await createVehicle(payload, profile);
        showToast('success', 'Vehicle registered', `${payload.manufacturer} ${payload.model} added to fleet.`);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to save vehicle record.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialVehicle ? `Edit Vehicle — ${initialVehicle.registrationNumber}` : 'Register New Vehicle'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="vehicle-form" className="btn btn-primary" disabled={saving || uploading}>
            {saving ? 'Saving...' : initialVehicle ? 'Save Changes' : 'Register Vehicle'}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <span>{error}</span>
        </div>
      )}

      <form id="vehicle-form" onSubmit={handleSubmit} className="form-grid">
        <div className="form-field">
          <label className="form-label">Manufacturer *</label>
          <input className="form-input" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} required />
        </div>
        <div className="form-field">
          <label className="form-label">Model *</label>
          <input className="form-input" value={model} onChange={(e) => setModel(e.target.value)} required />
        </div>
        <div className="form-field">
          <label className="form-label">Registration Number *</label>
          <input
            className="form-input"
            value={registrationNumber}
            onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
            required
          />
        </div>
        <div className="form-field">
          <label className="form-label">VIN / Chassis Number *</label>
          <input
            className="form-input"
            value={vin}
            onChange={(e) => setVin(e.target.value.toUpperCase())}
            required
          />
        </div>
        <div className="form-field">
          <label className="form-label">Engine Number</label>
          <input
            className="form-input"
            value={engineNumber}
            onChange={(e) => setEngineNumber(e.target.value.toUpperCase())}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Manufacturing Year *</label>
          <input
            type="number"
            min={1950}
            max={new Date().getFullYear() + 1}
            className="form-input"
            value={manufacturingYear}
            onChange={(e) => setManufacturingYear(Number(e.target.value))}
            required
          />
        </div>
        <div className="form-field">
          <label className="form-label">Fuel Type</label>
          <select className="form-select" value={fuelType} onChange={(e) => setFuelType(e.target.value as FuelType)}>
            <option value="PETROL">Petrol</option>
            <option value="DIESEL">Diesel</option>
            <option value="HYBRID">Hybrid</option>
            <option value="ELECTRIC">Electric</option>
            <option value="CNG">CNG</option>
            <option value="LPG">LPG</option>
          </select>
        </div>
        <div className="form-field">
          <label className="form-label">Transmission</label>
          <select
            className="form-select"
            value={transmission}
            onChange={(e) => setTransmission(e.target.value as TransmissionType)}
          >
            <option value="AUTOMATIC">Automatic</option>
            <option value="MANUAL">Manual</option>
            <option value="CVT">CVT</option>
            <option value="DCT">DCT</option>
            <option value="AMT">AMT</option>
          </select>
        </div>
        <div className="form-field">
          <label className="form-label">Mileage (km)</label>
          <input
            type="number"
            min={0}
            className="form-input"
            value={mileage}
            onChange={(e) => setMileage(Number(e.target.value))}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Purchase Price</label>
          <input
            type="number"
            min={0}
            step="0.01"
            className="form-input"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            placeholder="Optional"
          />
        </div>

        <div className="form-field">
          <label className="form-label">Link Customer Record</label>
          <select className="form-select" value={customerId} onChange={(e) => handleCustomerSelect(e.target.value)}>
            <option value="">— Walk-in / Manual Owner Entry —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} ({c.phoneNumber})
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label className="form-label">Vehicle Status</label>
          <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value as VehicleStatus)}>
            <option value="ACTIVE">Active</option>
            <option value="IN_INSPECTION">In Inspection</option>
            <option value="IN_REPAIR">In Repair</option>
            <option value="READY_FOR_SALE">Ready for Sale</option>
            <option value="SOLD">Sold</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">Owner Name *</label>
          <input className="form-input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
        </div>
        <div className="form-field">
          <label className="form-label">Owner Contact *</label>
          <input className="form-input" value={ownerContact} onChange={(e) => setOwnerContact(e.target.value)} required />
        </div>

        <div className="form-field">
          <label className="form-label">Registration Validity</label>
          <input
            type="date"
            className="form-input"
            value={registrationValidity}
            onChange={(e) => setRegistrationValidity(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Insurance Expiry</label>
          <input
            type="date"
            className="form-input"
            value={insuranceExpiry}
            onChange={(e) => setInsuranceExpiry(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Insurance Provider</label>
          <input
            className="form-input"
            value={insuranceProvider}
            onChange={(e) => setInsuranceProvider(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label className="form-label">Insurance Policy Number</label>
          <input
            className="form-input"
            value={insurancePolicyNumber}
            onChange={(e) => setInsurancePolicyNumber(e.target.value)}
          />
        </div>

        <div className="form-field full">
          <label className="form-label">Vehicle Photographs</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={15} />
              {uploading ? `Uploading (${uploadProgress}%)...` : 'Upload Vehicle Photos'}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={handlePhotoUpload} />
            </label>
            <span className="form-hint">Images are compressed automatically before uploading to Firebase Storage.</span>
          </div>
          {photoUrls.length > 0 && (
            <div className="photo-grid" style={{ marginTop: 10 }}>
              {photoUrls.map((url, idx) => (
                <div key={url} className="photo-card">
                  <img src={url} alt={`Vehicle ${idx + 1}`} />
                  <div className="photo-card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Photo {idx + 1}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger-text)', padding: 4 }}
                      onClick={() => setPhotoUrls((prev) => prev.filter((u) => u !== url))}
                      aria-label="Remove vehicle photo"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};

