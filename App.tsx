
import React, { useState, useEffect, useCallback } from 'react';
import type { AppStep, AirtableConfig, FieldMapping, SyncStatus, SyncLog } from './types';
import { AirtableIcon, GoogleContactsIcon, CheckCircleIcon, ArrowRightIcon, SyncIcon, UserCircleIcon, WarningIcon, InfoIcon } from './components/icons';
import { Spinner } from './components/Spinner';
import { fetchAirtableFields, fetchAirtableRecords } from './services/airtableService';
import { initGoogleClient, signIn, createContact, findContactByEmail } from './services/googleContactsService';
import type { AirtableRecord } from './types';

const GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com'; // Replace with your actual Google Client ID
const GOOGLE_API_KEY = 'YOUR_GOOGLE_API_KEY'; // Replace with your actual Google API Key
const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/contacts';

export default function App() {
  const [step, setStep] = useState<AppStep>('welcome');
  const [airtableConfig, setAirtableConfig] = useState<AirtableConfig | null>(null);
  const [airtableFields, setAirtableFields] = useState<string[]>([]);
  const [isGoogleReady, setIsGoogleReady] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userProfile, setUserProfile] = useState<{ name: string; email: string; picture: string } | null>(null);
  const [fieldMapping, setFieldMapping] = useState<FieldMapping>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ status: 'idle', logs: [] });
  const [lastSyncDate, setLastSyncDate] = useState<Date | null>(null);

  useEffect(() => {
    initGoogleClient(GOOGLE_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_SCOPES, () => setIsGoogleReady(true));
  }, []);

  const handleAirtableSubmit = async (config: AirtableConfig) => {
    setIsLoading(true);
    setError(null);
    try {
      const fields = await fetchAirtableFields(config);
      setAirtableFields(fields);
      setAirtableConfig(config);
      // Pre-populate mapping
      const initialMapping: FieldMapping = {};
      fields.forEach(field => {
        const lowerField = field.toLowerCase();
        if (lowerField.includes('name')) initialMapping['name'] = field;
        if (lowerField.includes('email')) initialMapping['email'] = field;
        if (lowerField.includes('phone')) initialMapping['phone'] = field;
        if (lowerField.includes('company') || lowerField.includes('organization')) initialMapping['company'] = field;
        if (lowerField.includes('title') || lowerField.includes('job')) initialMapping['jobTitle'] = field;
        if (lowerField.includes('notes')) initialMapping['notes'] = field;
      });
      setFieldMapping(initialMapping);
      setStep('google_setup');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const profile = await signIn();
      if(profile) {
        setUserProfile(profile);
        setIsSignedIn(true);
        setStep('mapping');
      } else {
        setError("Google Sign-In failed. Please try again.");
      }
    } catch (e) {
      setError('Google Sign-In failed. Please check your configuration and allow pop-ups.');
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleMappingUpdate = (googleField: keyof FieldMapping, airtableField: string) => {
    setFieldMapping(prev => ({ ...prev, [googleField]: airtableField }));
  };
  
  const handleStartSync = async () => {
    if (!airtableConfig || !fieldMapping.name || !fieldMapping.email) {
      setError("Airtable config and Name/Email mapping are required.");
      return;
    }
    
    setIsLoading(true);
    setError(null);
    setSyncStatus({ status: 'syncing', logs: [] });

    const addLog = (log: SyncLog) => {
      setSyncStatus(prev => ({ ...prev, logs: [...prev.logs, log] }));
    };

    try {
      addLog({ type: 'info', message: 'Fetching records from Airtable...' });
      const records = await fetchAirtableRecords(airtableConfig);
      addLog({ type: 'info', message: `Found ${records.length} records in Airtable.` });

      let createdCount = 0;
      let skippedCount = 0;
      let errorCount = 0;

      for (const record of records) {
        const contactName = record.fields[fieldMapping.name!] as string;
        const contactEmail = record.fields[fieldMapping.email!] as string;

        if (!contactName || !contactEmail) {
          addLog({ type: 'warn', message: `Skipping record ID ${record.id}: missing name or email.` });
          skippedCount++;
          continue;
        }

        try {
          addLog({ type: 'info', message: `Processing: ${contactName} (${contactEmail})` });
          const existingContact = await findContactByEmail(contactEmail);

          if (existingContact) {
            addLog({ type: 'info', message: `Contact already exists for ${contactEmail}. Skipping.` });
            skippedCount++;
          } else {
            const newContact = {
              names: [{ givenName: contactName }],
              emailAddresses: [{ value: contactEmail, type: 'work' }],
              phoneNumbers: fieldMapping.phone && record.fields[fieldMapping.phone] ? [{ value: record.fields[fieldMapping.phone] as string, type: 'work' }] : [],
              organizations: fieldMapping.company && record.fields[fieldMapping.company] ? [{ name: record.fields[fieldMapping.company] as string, title: (fieldMapping.jobTitle && record.fields[fieldMapping.jobTitle] as string) || undefined }] : [],
              biographies: fieldMapping.notes && record.fields[fieldMapping.notes] ? [{ value: record.fields[fieldMapping.notes] as string }] : [],
            };
            await createContact(newContact);
            addLog({ type: 'success', message: `Successfully created contact for ${contactName}.` });
            createdCount++;
          }
        } catch (e) {
          addLog({ type: 'error', message: `Failed to process ${contactName}: ${(e as Error).message}` });
          errorCount++;
        }
      }

      addLog({ type: 'info', message: `Sync complete! Created: ${createdCount}, Skipped: ${skippedCount}, Errors: ${errorCount}` });
      setSyncStatus(prev => ({ ...prev, status: 'completed' }));
      setLastSyncDate(new Date());

    } catch (e) {
      const errorMessage = (e as Error).message;
      setError(`Sync failed: ${errorMessage}`);
      addLog({ type: 'error', message: `Sync failed: ${errorMessage}`});
      setSyncStatus(prev => ({ ...prev, status: 'error' }));
    } finally {
      setIsLoading(false);
    }
  };

  const resetConfiguration = () => {
    setStep('welcome');
    setAirtableConfig(null);
    setAirtableFields([]);
    setIsSignedIn(false);
    setUserProfile(null);
    setFieldMapping({});
    setSyncStatus({ status: 'idle', logs: [] });
    setLastSyncDate(null);
  };

  const renderContent = () => {
    switch (step) {
      case 'welcome':
        return <WelcomeScreen onNext={() => setStep('airtable_setup')} />;
      case 'airtable_setup':
        return <AirtableSetupForm onSubmit={handleAirtableSubmit} loading={isLoading} error={error} />;
      case 'google_setup':
        return <GoogleSetup onSignIn={handleGoogleSignIn} loading={isLoading || !isGoogleReady} error={error} />;
      case 'mapping':
        return <FieldMappingScreen airtableFields={airtableFields} mapping={fieldMapping} onUpdateMapping={handleMappingUpdate} onNext={() => setStep('dashboard')} />;
      case 'dashboard':
        return <Dashboard 
          syncStatus={syncStatus} 
          lastSyncDate={lastSyncDate} 
          onStartSync={handleStartSync} 
          loading={isLoading}
          airtableConfig={airtableConfig}
          userProfile={userProfile}
          onReset={resetConfiguration}
        />;
      default:
        return <div>Invalid step</div>;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-2xl bg-white shadow-2xl rounded-2xl overflow-hidden">
        <Header step={step} />
        <div className="p-6 md:p-8">
          {renderContent()}
        </div>
      </div>
       <footer className="text-center mt-6 text-sm text-slate-500">
        <p>Airtable to Google Contacts Sync Tool</p>
      </footer>
    </div>
  );
}

const Header = ({ step }: { step: AppStep }) => (
  <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
    <h1 className="text-3xl font-bold text-center">Airtable to Google Contacts Sync</h1>
    <p className="text-center text-indigo-200 mt-1">Keep your contacts in sync, effortlessly.</p>
    <div className="flex justify-center items-center space-x-4 mt-4">
      <AirtableIcon className="w-8 h-8 text-white" />
      <ArrowRightIcon className="w-6 h-6 text-indigo-300" />
      <GoogleContactsIcon className="w-8 h-8 text-white" />
    </div>
  </div>
);

const WelcomeScreen = ({ onNext }: { onNext: () => void }) => (
  <div className="text-center">
    <h2 className="text-2xl font-semibold text-slate-800 mb-2">Welcome!</h2>
    <p className="text-slate-600 mb-6">This tool will help you sync your contacts from Airtable to Google Contacts in a few simple steps.</p>
    <button onClick={onNext} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out transform hover:scale-105">
      Get Started
    </button>
  </div>
);

const AirtableSetupForm = ({ onSubmit, loading, error }: { onSubmit: (config: AirtableConfig) => void; loading: boolean; error: string | null }) => {
  const [config, setConfig] = useState<AirtableConfig>({ apiKey: '', baseId: '', tableId: '' });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setConfig({ ...config, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(config);
  };
  
  return (
    <div>
      <h2 className="text-2xl font-semibold text-slate-800 mb-4 text-center">Step 1: Connect to Airtable</h2>
      {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg relative mb-4" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="apiKey" className="block text-sm font-medium text-slate-700">API Key</label>
          <input type="password" name="apiKey" id="apiKey" value={config.apiKey} onChange={handleChange} required className="mt-1 block w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm shadow-sm placeholder-slate-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"/>
        </div>
        <div>
          <label htmlFor="baseId" className="block text-sm font-medium text-slate-700">Base ID</label>
          <input type="text" name="baseId" id="baseId" value={config.baseId} onChange={handleChange} required className="mt-1 block w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm shadow-sm placeholder-slate-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"/>
        </div>
        <div>
          <label htmlFor="tableId" className="block text-sm font-medium text-slate-700">Table Name or ID</label>
          <input type="text" name="tableId" id="tableId" value={config.tableId} onChange={handleChange} required className="mt-1 block w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm shadow-sm placeholder-slate-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"/>
        </div>
        <button type="submit" disabled={loading} className="w-full flex justify-center items-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out disabled:bg-slate-400">
          {loading ? <Spinner /> : 'Connect & Fetch Fields'}
        </button>
      </form>
    </div>
  );
};

const GoogleSetup = ({ onSignIn, loading, error }: { onSignIn: () => void; loading: boolean; error: string | null }) => (
  <div className="text-center">
    <h2 className="text-2xl font-semibold text-slate-800 mb-4">Step 2: Connect to Google</h2>
    <p className="text-slate-600 mb-6">Sign in with your Google Account to grant permission to create contacts.</p>
    {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg relative mb-4" role="alert">{error}</div>}
    <button onClick={onSignIn} disabled={loading} className="w-full flex justify-center items-center gap-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out disabled:bg-slate-200">
      {loading ? <Spinner /> : <><GoogleContactsIcon className="w-6 h-6" /> Sign in with Google</>}
    </button>
  </div>
);

const FieldMappingScreen = ({ airtableFields, mapping, onUpdateMapping, onNext }: { airtableFields: string[], mapping: FieldMapping, onUpdateMapping: (googleField: keyof FieldMapping, airtableField: string) => void, onNext: () => void }) => {
  const googleFields: { key: keyof FieldMapping; label: string; required: boolean }[] = [
    { key: 'name', label: 'Full Name', required: true },
    { key: 'email', label: 'Email Address', required: true },
    { key: 'phone', label: 'Phone Number', required: false },
    { key: 'company', label: 'Company/Organization', required: false },
    { key: 'jobTitle', label: 'Job Title', required: false },
    { key: 'notes', label: 'Notes', required: false },
  ];

  return (
    <div>
      <h2 className="text-2xl font-semibold text-slate-800 mb-2 text-center">Step 3: Map Your Fields</h2>
      <p className="text-slate-600 mb-6 text-center">Match your Airtable fields to the corresponding Google Contacts fields.</p>
      <div className="space-y-4">
        {googleFields.map(({ key, label, required }) => (
          <div key={key} className="grid grid-cols-2 gap-4 items-center">
            <label className="font-medium text-slate-700 text-right">
              {label} {required && <span className="text-red-500">*</span>}
            </label>
            <select
              value={mapping[key] || ''}
              onChange={(e) => onUpdateMapping(key, e.target.value)}
              className="block w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">-- Select Airtable Field --</option>
              {airtableFields.map(field => (
                <option key={field} value={field}>{field}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
       <button onClick={onNext} disabled={!mapping.name || !mapping.email} className="w-full mt-8 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out disabled:bg-slate-400">
        Continue to Dashboard
      </button>
    </div>
  );
};

const Dashboard = ({ syncStatus, lastSyncDate, onStartSync, loading, airtableConfig, userProfile, onReset }: { syncStatus: SyncStatus, lastSyncDate: Date | null, onStartSync: () => void, loading: boolean, airtableConfig: AirtableConfig | null, userProfile: { name: string; email: string; picture: string } | null, onReset: () => void }) => (
  <div className="text-center">
    <h2 className="text-2xl font-semibold text-slate-800 mb-4">Sync Dashboard</h2>
    
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left mb-6">
      <div className="bg-slate-100 p-4 rounded-lg flex items-center gap-3">
        <AirtableIcon className="w-8 h-8 text-blue-600 flex-shrink-0" />
        <div>
          <p className="font-semibold text-slate-800">Airtable Connected</p>
          <p className="text-sm text-slate-500 truncate" title={airtableConfig?.baseId}>Base: {airtableConfig?.baseId}</p>
        </div>
      </div>
      <div className="bg-slate-100 p-4 rounded-lg flex items-center gap-3">
        {userProfile?.picture ? <img src={userProfile.picture} alt="user" className="w-8 h-8 rounded-full" /> : <UserCircleIcon className="w-8 h-8 text-slate-500 flex-shrink-0" />}
        <div>
          <p className="font-semibold text-slate-800">Google Connected</p>
          <p className="text-sm text-slate-500 truncate" title={userProfile?.email}>{userProfile?.email}</p>
        </div>
      </div>
    </div>
    
    <div className="bg-blue-50 border-l-4 border-blue-500 text-blue-700 p-4 mb-6 text-left flex items-start gap-3">
      <InfoIcon className="w-6 h-6 flex-shrink-0 mt-1"/>
      <div>
        <h3 className="font-bold">Daily Sync</h3>
        <p>This is a browser-based tool. To sync daily, please leave this tab open or visit this page and click the sync button once a day.</p>
      </div>
    </div>

    <button onClick={onStartSync} disabled={loading} className="w-full flex justify-center items-center gap-3 bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg transition duration-300 ease-in-out transform hover:scale-105 disabled:bg-slate-400">
      {loading ? <Spinner /> : <><SyncIcon className="w-6 h-6"/> Sync Contacts Now</>}
    </button>
    
    {lastSyncDate && <p className="text-sm text-slate-500 mt-2">Last successful sync: {lastSyncDate.toLocaleString()}</p>}
    
    {syncStatus.logs.length > 0 && (
      <div className="mt-6 text-left bg-slate-900 text-white font-mono text-xs rounded-lg p-4 h-64 overflow-y-auto">
        <p className="pb-2 border-b border-slate-700 mb-2">Sync Log:</p>
        {syncStatus.logs.map((log, index) => (
          <div key={index} className={`flex items-start gap-2 ${log.type === 'error' ? 'text-red-400' : log.type === 'success' ? 'text-green-400' : log.type === 'warn' ? 'text-yellow-400' : 'text-slate-400'}`}>
            <span className="flex-shrink-0">
              {log.type === 'success' && <CheckCircleIcon className="w-4 h-4" />}
              {log.type === 'error' && <WarningIcon className="w-4 h-4" />}
              {log.type === 'warn' && <WarningIcon className="w-4 h-4" />}
              {log.type === 'info' && <InfoIcon className="w-4 h-4" />}
            </span>
            <p>{log.message}</p>
          </div>
        ))}
      </div>
    )}

    <button onClick={onReset} className="text-sm text-slate-500 hover:text-red-600 mt-6">Reset Configuration & Start Over</button>
  </div>
);
