/**
 * Production-build stub for demo-only modules.
 *
 * vite.config.ts aliases every demo-*, communications-*, location-* and
 * registry-admin module to this file for non-fixture production builds, so
 * PREVIEW personas/data/copy are excluded from the shipped bundle entirely
 * (not merely unrendered). Demo/fixture builds and tests use the real
 * modules. Nothing here may render fictional data: components render null,
 * hooks report "no demo", and pure helpers throw if ever called, because
 * every call site is behind DEMO_MODE_ENABLED (false in production).
 */
import { createContext, createElement } from "react";

const unavailable = (): never => {
  throw new Error("Preview module is not available in the production build");
};
const NullComponent = () =>
  createElement("main", null, createElement("h1", null, "Not available yet"));

export const DemoContext = createContext<null>(null);
export const useOptionalDemo = (): null => null;
export const useDemo = unavailable;

// Components (render nothing in production)
export const AddressEditor = NullComponent;
export const AuditPanel = NullComponent;
export const AvailabilityPanel = NullComponent;
export const BookingList = NullComponent;
export const CityPicker = NullComponent;
export const CommunicationsPage = NullComponent;
export const DemoAuth = NullComponent;
export const DemoBookingDetail = NullComponent;
export const DemoBookingRoute = NullComponent;
export const DemoBookings = NullComponent;
export const DemoControls = NullComponent;
export const DemoHydration = NullComponent;
export const DemoNotifications = NullComponent;
export const DemoOnboarding = NullComponent;
export const DemoOperationsAnalytics = NullComponent;
export const DemoPage = NullComponent;
export const DemoPersonaEntry = NullComponent;
export const DemoPersonaSwitchLink = NullComponent;
export const DemoProvider = NullComponent;
export const DemoRolePage = NullComponent;
export const PhoneVerification = NullComponent;
export const PriceBreakdown = NullComponent;
export const PricingPanel = NullComponent;
export const RegistryAdmin = NullComponent;
export const RoleGate = NullComponent;
export const SampleProviders = NullComponent;

// Data / helpers (never reached in production; fail closed if they are)
export const addressSchema = unavailable;
export const calculate = unavailable;
export const categoriesDemo: never[] = [];
export const categoryLabel = unavailable;
export const checkDemoVerification = unavailable;
export const cityForZone = unavailable;
export const commCopy = {};
export const communicationsSeed = unavailable;
export const ct = unavailable;
export const demoActionToken = unavailable;
export const demoBillLines = unavailable;
export const demoCopy = {};
export const demoServiceRecordFile = unavailable;
export const distanceKm = unavailable;
export const dt = unavailable;
export const eligibility = unavailable;
export const eligible = unavailable;
export const enabledServices = unavailable;
export const enqueueNotification = unavailable;
export const entitySchemas = {};
export const estimateMessageCost = unavailable;
export const eventLabel = unavailable;
export const events: never[] = [];
export const fifthExample = unavailable;
export const formattedAddress = unavailable;
export const initialOtp = unavailable;
export const initialPolicy = {};
export const locationCopy = {};
export const lt = unavailable;
export const maskPhone = unavailable;
export const money = unavailable;
export const mutateCommunications = unavailable;
export const normalizePhone = unavailable;
export const offerState = unavailable;
export const parseDemoBookingDate = unavailable;
export const placeLabel = unavailable;
export const preference = unavailable;
export const ratesFor = unavailable;
export const registrySeed = unavailable;
export const rolePath = unavailable;
export const samplePhone = unavailable;
export const scenarioSeed = unavailable;
export const seed = unavailable;
export const smsSegments = unavailable;
export const startDemoVerification = unavailable;
export const statusLabel = unavailable;
export const transition = unavailable;
export const whatsappAllowed = unavailable;

export const AppWelcome = NullComponent;
export const AppHome = NullComponent;
export const AppService = NullComponent;
export const AppProviders = NullComponent;
export const AppProvider = NullComponent;
export const AppBookDetails = NullComponent;
export const AppBookAddress = NullComponent;
export const AppBookConfirm = NullComponent;
export const AppTrack = NullComponent;
export const AppComplete = NullComponent;
export const AppProfile = NullComponent;
export const TaxDisclosure = NullComponent;
export const AppShell = NullComponent;
