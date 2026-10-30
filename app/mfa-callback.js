import React from 'react';
import { Redirect } from 'expo-router';
// Credentials are exchanged by the pending AuthSession callback, not by a route.
export default function MfaCallback() { return <Redirect href="/" />; }
