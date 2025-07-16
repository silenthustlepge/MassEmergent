import requests
import json

# --- Configuration ---
# Details from the HAR file
LOGIN_URL = "https://snksxwkyumhdykyrhhch.supabase.co/auth/v1/token?grant_type=password"
API_BASE_URL = "https://api.emergent.sh"
API_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNua3N4d2t5dW1oZHlreXJoaGNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MjQ3NzI2NDYsImV4cCI6MjA0MDM0ODY0Nn0.3unO6zdz2NilPL2xdxt7OjvZA19copj3Q7ulIjPVDLQ"

# Preloaded user credentials
EMAIL = "ps1llylih8@illubd.com"
PASSWORD = "aA1!4c3vuGjP"

def login_and_get_token(session):
    """Logs in to the service and returns the access token."""
    print("--- 1. Authenticating ---")
    login_payload = {
        "email": EMAIL,
        "password": PASSWORD,
        "gotrue_meta_security": {}
    }
    headers = {
        "apikey": API_KEY,
        "Content-Type": "application/json"
    }
    
    try:
        response = session.post(LOGIN_URL, headers=headers, json=login_payload)
        
        if response.status_code == 200:
            access_token = response.json().get("access_token")
            print("✅ Login successful. Token obtained.")
            return access_token
        else:
            print(f"❌ Login failed. Status: {response.status_code}, Response: {response.text}")
            return None
    except requests.exceptions.RequestException as e:
        print(f"❌ An error occurred during login: {e}")
        return None

def probe_endpoint(session, method, endpoint, payload=None):
    """Probes a single endpoint and prints the result."""
    url = f"{API_BASE_URL}{endpoint}"
    print(f"\n▶️ Probing [{method}] {url}")
    if payload:
        print(f"   Payload: {json.dumps(payload)}")
        
    try:
        if method.upper() == 'GET':
            response = session.get(url)
        elif method.upper() == 'POST':
            response = session.post(url, json=payload)
        elif method.upper() == 'PUT':
            response = session.put(url, json=payload)
        elif method.upper() == 'PATCH':
            response = session.patch(url, json=payload)
        else:
            print(f"Unsupported method: {method}")
            return

        print(f"   Status: {response.status_code}")
        
        # Try to print JSON content if available, otherwise print raw text
        try:
            print(f"   Response: {json.dumps(response.json(), indent=2)}")
        except json.JSONDecodeError:
            if response.text:
                print(f"   Response (non-JSON): {response.text[:200]}...") # Truncate long responses
            else:
                print("   Response: (No content)")

    except requests.exceptions.RequestException as e:
        print(f"❌ An error occurred while probing {url}: {e}")


def main():
    """Main function to run the deep dive."""
    session = requests.Session()
    
    # Step 1: Login and set up the session with the auth token
    access_token = login_and_get_token(session)
    if not access_token:
        return # Stop if login fails
        
    session.headers.update({
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    })
    
    print("\n--- 2. Deep Diving for Profile Endpoints ---")
    
    # A list of endpoints to probe (method, path, optional_payload)
    endpoints_to_probe = [
        # --- Known Endpoints (from HAR) ---
        ('GET', '/user/details', None),
        ('GET', '/credits/balance', None),
        
        # --- Educated Guesses (Probing) ---
        # GET requests to discover data structures
        ('GET', '/user', None),
        ('GET', '/user/profile', None),
        ('GET', '/user/settings', None),
        ('GET', '/account', None),
        
        # PATCH/PUT requests to find update payloads
        # We use a payload based on the response from GET /user/details
        ('PATCH', '/user/details', {"github": {"account_name": "test-account"}}),
        ('PUT', '/user/details', {"id": "test", "github": {"authorized": True, "account_name": "test-account"}}), # A more complete payload for PUT
        ('PATCH', '/user/profile', {"full_name": "Test Name"}), # Guessing a common field
    ]
    
    for method, endpoint, payload in endpoints_to_probe:
        probe_endpoint(session, method, endpoint, payload)
        
    print("\n--- Deep Dive Complete ---")

if __name__ == "__main__":
    main()