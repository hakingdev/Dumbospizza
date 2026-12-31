import { Header } from '../../components/header';
import { Footer } from '../../components/footer';
import CookieConsent from '../../components/CookieConsent';
import OrdersDisabledModal from '../../components/OrdersDisabledModal';
import PromotionsModal from '../../components/promotions/PromotionsModal';
import PromotionOfferManager from '../../components/promotions/PromotionOfferManager';
import GiftThresholdReminder from '../../components/promotions/GiftThresholdReminder';
import { QuickSearchProvider } from '../../lib/contexts/QuickSearchContext';

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <QuickSearchProvider>
      <Header />
      <main className="min-h-screen">
        {children}
      </main>
      <Footer />
      <CookieConsent />
      <OrdersDisabledModal />
      <PromotionsModal />
      <PromotionOfferManager />
      <GiftThresholdReminder />
    </QuickSearchProvider>
  );
}

