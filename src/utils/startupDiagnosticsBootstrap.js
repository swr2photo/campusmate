// Install before the app's other entry imports can initialize native features.
import { installStartupDiagnostics } from './startupDiagnostics';

installStartupDiagnostics();
