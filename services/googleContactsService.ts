
import type { GoogleContactPerson } from "../types";

declare global {
  interface Window {
    gapi: any;
    google: any;
  }
}

let tokenClient: any;

export function initGoogleClient(apiKey: string, clientId: string, scope: string, callback: () => void) {
  const script = document.createElement('script');
  script.src = 'https://apis.google.com/js/api.js';
  script.async = true;
  script.defer = true;
  script.onload = () => {
    window.gapi.load('client', async () => {
      await window.gapi.client.init({
        apiKey: apiKey,
        discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/people/v1/rest'],
      });
      
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: scope,
        callback: '', // defined at call time
      });
      callback();
    });
  };
  document.body.appendChild(script);
}

export function signIn(): Promise<{ name: string; email: string; picture: string } | null> {
  return new Promise((resolve, reject) => {
    if (!tokenClient) {
      return reject('Google API client not initialized.');
    }

    const callback = (resp: any) => {
      if (resp.error) {
        return reject(resp.error);
      }
      // Get user profile info
      window.gapi.client.people.people.get({
        resourceName: 'people/me',
        personFields: 'names,emailAddresses,photos',
      }).then((profileResponse: any) => {
        const profile = profileResponse.result;
        const primaryName = profile.names?.[0]?.displayName;
        const primaryEmail = profile.emailAddresses?.[0]?.value;
        const primaryPhoto = profile.photos?.[0]?.url;
        resolve({ name: primaryName, email: primaryEmail, picture: primaryPhoto });
      }).catch(reject);
    };

    tokenClient.callback = callback;

    if (window.gapi.client.getToken() === null) {
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } else {
      tokenClient.requestAccessToken({ prompt: '' });
    }
  });
}

export async function findContactByEmail(email: string): Promise<any | null> {
    try {
        const response = await window.gapi.client.people.people.searchContacts({
            query: email,
            readMask: 'emailAddresses,names',
        });
        
        const results = response.result.results;
        if (results && results.length > 0) {
            for(const result of results) {
                const person = result.person;
                if (person.emailAddresses) {
                    for (const emailAddress of person.emailAddresses) {
                        if (emailAddress.value === email) {
                            return person;
                        }
                    }
                }
            }
        }
        return null;
    } catch (error) {
        console.error('Error finding contact by email:', error);
        throw new Error('Failed to search for contacts.');
    }
}


export async function createContact(person: GoogleContactPerson) {
  try {
    const response = await window.gapi.client.people.people.createContact({
      resource: person,
    });
    return response.result;
  } catch (error: any) {
    console.error('Error creating contact:', error);
    throw new Error(error.result?.error?.message || 'Failed to create contact.');
  }
}
