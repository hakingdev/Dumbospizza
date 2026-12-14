import type { Metadata } from 'next';
import Link from 'next/link';
import { SELLER } from '../../../lib/company';

export const metadata: Metadata = {
  title: 'Teilnahmebedingungen PS5-Gewinnspiel | Dumbos Pizza Bad Kissingen',
  description:
    'Teilnahmebedingungen und Datenschutzhinweise für das Gewinnspiel „Sticker sammeln & PS5 freischalten“ von Dumbos Pizza (Weisses Haus GmbH).',
  robots: { index: true, follow: true },
};

export default function TeilnahmebedingungenPs5Page() {
  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      <div className="mb-6">
        <Link
          href="/aktion-ps5"
          className="inline-flex items-center text-sm font-semibold text-primary-600 hover:text-primary-700"
        >
          ← Zurück zur Aktionsseite „Sticker sammeln &amp; PS5 freischalten“
        </Link>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-10">
        <span className="inline-block rounded-full bg-orange-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-orange-800">
          Rechtliche Bedingungen · Stand: Dezember 2026
        </span>
        <h1 className="mt-3 text-2xl font-extrabold text-gray-900 sm:text-3xl">
          Teilnahmebedingungen für das Gewinnspiel „Sticker sammeln &amp; PS5 freischalten“
        </h1>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-gray-700 sm:text-base">
          <section>
            <h2 className="text-lg font-bold text-gray-900">
              1. Veranstalter und Unabhängigkeitshinweis
            </h2>
            <p className="mt-2">
              Veranstalter dieses Gewinnspiels ist die <strong>{SELLER.legalName}</strong> (handelnd
              unter der Marke „{SELLER.marketingName}“), {SELLER.street}, {SELLER.postalCode}{' '}
              {SELLER.city}, {SELLER.country}, vertreten durch den Geschäftsführer{' '}
              {SELLER.managingDirector}, eingetragen im Handelsregister des {SELLER.registerCourt}{' '}
              unter {SELLER.registerNumber}, E-Mail:{' '}
              <a href={`mailto:${SELLER.email}`} className="text-primary-600 underline">
                {SELLER.email}
              </a>
              , Telefon: {SELLER.phone} (im Folgenden „Veranstalter“ oder „Dumbos Pizza“).
            </p>
            <p className="mt-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 sm:text-sm">
              Dieses Gewinnspiel steht in keiner Verbindung zu{' '}
              <strong>Sony Interactive Entertainment Inc.</strong> (oder verbundenen Unternehmen),{' '}
              <strong>Instagram / Meta Platforms Ireland Ltd.</strong>, <strong>Apple Inc.</strong>{' '}
              oder <strong>Google LLC</strong> und wird von diesen Unternehmen in keiner Weise
              gesponsert, unterstützt, begleitet oder organisiert. Empfänger der im Rahmen des
              Gewinnspiels bereitgestellten Informationen ist ausschließlich der Veranstalter.
              Sämtliche Fragen, Kommentare oder Ansprüche im Zusammenhang mit dem Gewinnspiel sind
              ausschließlich an den Veranstalter zu richten. „PlayStation“ und „PS5“ sind
              eingetragene Marken der Sony Interactive Entertainment Inc.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">2. Aktionszeitraum</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong>Sammelzeitraum für Bestellungen:</strong> Montag,{' '}
                <strong>14.12.2026, 00:00 Uhr</strong>, bis Sonntag,{' '}
                <strong>28.02.2027, 23:59 Uhr</strong> (jeweils Ortszeit Europe/Berlin). Maßgeblich
                für die Zuordnung zum Sammelzeitraum ist der Zeitpunkt des Bestelleingangs beim
                Veranstalter.
              </li>
              <li>
                <strong>Abschlussfrist für Bestellungen (Vorbestellungen / Lieferungen):</strong>{' '}
                Damit Sticker aus einer innerhalb des Sammelzeitraums aufgegebenen Bestellung an der
                Verlosung teilnehmen, muss die Bestellung bis spätestens Montag,{' '}
                <strong>01.03.2027, 17:30 Uhr</strong> (Europe/Berlin), vollständig abgeschlossen
                (zugestellt bzw. im Restaurant abgeholt und bezahlt) sowie nicht storniert worden
                sein.
              </li>
              <li>
                <strong>Ziehung des Hauptgewinns:</strong> Montag,{' '}
                <strong>01.03.2027, um 18:00 Uhr</strong> (Europe/Berlin).
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">3. Teilnahmeberechtigung</h2>
            <p className="mt-2">
              Teilnahmeberechtigt sind ausschließlich natürliche Personen, die zum Zeitpunkt der
              Teilnahme das <strong>18. Lebensjahr vollendet</strong> haben, ihren Wohnsitz in
              Deutschland haben und über ein{' '}
              <strong>
                registriertes Kundenkonto („Mein Konto“) auf der offiziellen Website dumbospizza.de
              </strong>{' '}
              verfügen. Die Erstellung eines Kundenkontos auf <code>dumbospizza.de</code> ist
              kostenlos und nicht an eine Werbe-Einwilligung gekoppelt. Von der Teilnahme
              ausgeschlossen sind gesetzliche Vertreter und Mitarbeiter der {SELLER.legalName} sowie
              deren im selben Haushalt lebende Angehörige, ebenso wie Personen, die sich
              unerlaubter Hilfsmittel bedienen oder Manipulationen vornehmen.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              4. Teilnahme und Vergabe von Stickern (nur für registrierte Nutzer)
            </h2>
            <ol className="mt-2 list-decimal space-y-2 pl-5">
              <li>
                <strong>Pflicht zum registrierten Kundenkonto:</strong> Die Teilnahme erfolgt
                ausschließlich über ein vor Aufgabe der Bestellung registriertes Kundenkonto („Mein
                Konto“) auf <strong>dumbospizza.de</strong>.{' '}
                <strong>
                  Gastbestellungen ohne registriertes Kundenkonto nehmen nicht am Gewinnspiel teil
                  und erhalten keine Sticker
                </strong>{' '}
                (auch keine nachträgliche Gutschrift bei einer erst nach der Bestellung erfolgenden
                Registrierung).
              </li>
              <li>
                <strong>Ausschließlich über die Website dumbospizza.de (kein Lieferando):</strong>{' '}
                Teilnahmeberechtigt sind <strong>ausschließlich Direktbestellungen</strong>{' '}
                (Lieferung und Selbstabholung), die direkt über unsere offizielle Website{' '}
                <strong>dumbospizza.de</strong> aufgegeben werden.{' '}
                <strong className="text-red-700">
                  Käufe und Bestellungen über Lieferando sowie über sonstige Drittplattformen,
                  Lieferportale oder telefonische/externe Kanäle werden nicht berücksichtigt
                </strong>{' '}
                und berechtigen nicht zum Erhalt von Stickern. Eine nachträgliche Anrechnung oder
                Übertragung von Lieferando-Bestellungen ist ausgeschlossen.
              </li>
              <li>
                Voraussetzung für den Erhalt eines Stickers ist ein{' '}
                <strong>anrechenbarer Netto-Warenwert von mindestens 30,00 €</strong> in einer
                einzelnen Bestellung.{' '}
                <strong>
                  Pro qualifizierender Bestellung ab 30,00 € anrechenbarem Warenwert erhält der
                  Teilnehmer genau 1 virtuellen Sticker
                </strong>{' '}
                — unabhängig davon, wie hoch der Bestellwert über 30,00 € liegt (Beispiel: bis
                29,99 € = 0 Sticker; ab 30,00 €, auch bei z. B. 60,00 € oder 90,00 € in einer
                Bestellung = 1 Sticker; ausgenommen hiervon ist lediglich der einmalige
                Neukunden-Bonus nach Ziffer 4.5). Ein Zusammenrechnen mehrerer Bestellungen unter
                30,00 € über verschiedene Bestellungen hinweg findet nicht statt.
              </li>
              <li>
                <strong>Berechnung des anrechenbaren Warenwerts:</strong> Maßgeblich ist der
                tatsächliche Warenwert der Speisen und Getränke <strong>nach Abzug</strong>{' '}
                sämtlicher Rabatte, Aktionsvorteile (z. B. 2+1- oder BOGO-Aktionen),
                Gutscheine/Rabattcodes sowie eingelöster Treuepunkte. <strong>Nicht</strong> zum
                anrechenbaren Warenwert zählen Liefergebühren, Pfandbeträge, Trinkgelder sowie
                etwaige Mindermengenzuschläge.
              </li>
              <li>
                <strong>Neukunden-Bonus (+1 Sticker):</strong> Teilnehmer, unter deren Telefonnummer
                vor ihrer ersten qualifizierenden Aktionsbestellung noch nie eine abgeschlossene
                Website-Bestellung auf <code>dumbospizza.de</code> erfasst wurde, erhalten
                einmalig bei ihrer{' '}
                <strong>
                  ersten qualifizierenden Bestellung auf dumbospizza.de mit einem anrechenbaren
                  Warenwert ab 30,00 €
                </strong>{' '}
                einen zusätzlichen Bonus-Sticker (+1 Sticker). Bei Erstbestellungen unter 30,00 €
                anrechenbarem Warenwert oder bei früheren/aktuellen Lieferando-Bestellungen wird
                kein Bonus-Sticker gewährt.
              </li>
              <li>
                <strong>Gutschrift und Stornierung:</strong> Bis zum Abschluss der Bestellung werden
                Sticker als „ausstehend“ vorgemerkt. Verbindlich gutgeschrieben („bestätigt“) werden
                Sticker erst, sobald die Bestellung vollständig ausgeliefert bzw. im Restaurant
                abgeholt und bezahlt wurde. Wird eine Bestellung ganz oder teilweise storniert,
                widerrufen oder rückabgewickelt, entfallen die hierfür vorgemerkten bzw.
                gutgeschriebenen Sticker entsprechend.
              </li>
              <li>
                Für die Teilnahme fallen über den regulären Kaufpreis der bestellten Speisen und
                Getränke hinaus keine zusätzlichen Teilnahmegebühren oder erhöhten Produktpreise an.
              </li>
            </ol>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">5. Sammelkarte und Lose</h2>
            <p className="mt-2">
              Je <strong>15 bestätigte Sticker</strong>, die derselben Telefonnummer zugeordnet
              sind, ergeben automatisch <strong>1 digitales Los</strong> für die Hauptziehung. Die
              Anzahl der Lose pro Teilnehmer ist unbegrenzt (z. B. 30 Sticker = 2 Lose, 45 Sticker =
              3 Lose). Jedes gültige Los erhält für die Ziehung eine eindeutige fortlaufende
              Losnummer (1 bis N) und besitzt die exakt gleiche Gewinnchance. Verbleibende
              Einzelsticker unterhalb eines vollen 15er-Blocks ergeben kein anteiliges Los, zählen
              jedoch für den Trostpreis nach Ziffer 8.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              6. Hauptgewinn und Community-Schwelle (15 Lose)
            </h2>
            <p className="mt-2">
              Unter allen gültigen Losen wird genau <strong>ein (1) Hauptgewinner</strong>{' '}
              ermittelt. Welcher Hauptgewinn zur Verlosung kommt, richtet sich transparent nach der
              Gesamtzahl aller von sämtlichen Teilnehmern gemeinsam bis zum Abschlussstichtag
              (01.03.2027, 17:30 Uhr) gesammelten <strong>bestätigten Lose</strong>:
            </p>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>
                <strong>Ab insgesamt mindestens 15 bestätigten Losen (Community-Ziel erreicht):</strong>{' '}
                Verlost wird <strong>1 × Sony PlayStation 5 Digital Edition (Slim)</strong> in
                serienmäßiger Standardausstattung (inkl. 1 DualSense Wireless-Controller, ohne
                 optisches Laufwerk und ohne zusätzliche Spiele).
              </li>
              <li>
                <strong>Bei insgesamt weniger als 15 bestätigten Losen:</strong> Anstelle der
                Konsole wird ein{' '}
                <strong>Dumbos-Pizza-Gutscheinpaket im Gesamtwert von 100,00 €</strong>, bestehend
                aus <strong>4 persönlichen Einzelgutscheinen zu je 25,00 €</strong>, verlost. Jeder
                der vier 25,00-€-Gutscheine ist einmalig ausschließlich für eine Direktbestellung
                über die Website <code>dumbospizza.de</code> (nicht über Lieferando) ab einem
                anrechenbaren Mindestwarenwert von 25,00 € im Zeitraum vom{' '}
                <strong>02.03.2027 bis zum 31.08.2027</strong> einlösbar, an die
                Gewinner-Telefonnummer gebunden und nicht mit anderen Rabattcodes kombinierbar; ein
                etwaiger Restbetrag unter 25,00 € verfällt.
              </li>
            </ul>
            <p className="mt-2">
              Der aktuelle Stand der gemeinsam gesammelten bestätigten Lose wird laufend (ohne
              personenbezogene Daten) auf{' '}
              <Link href="/aktion-ps5" className="text-primary-600 underline">
                dumbospizza.de/aktion-ps5
              </Link>{' '}
              angezeigt. Maßgeblich für das Erreichen der 15-Lose-Schwelle ist ausschließlich der
              tatsächliche Stand bestätigter, nicht stornierter Lose zum Zeitpunkt der Ziehung. Eine
              Barauszahlung, ein Umtausch oder eine Übertragung des Gewinns auf Dritte ist
              ausgeschlossen. Für den Sachpreis übernimmt der Veranstalter selbst keine über die
              unentgeltliche Gewinnzuwendung hinausgehende kaufrechtliche Gewährleistung, übergibt
              dem Gewinner jedoch den Original-Kaufbeleg zur Geltendmachung etwaiger
              Herstellergarantien bzw. Händleransprüche.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              7. Ziehung (random.org), Benachrichtigung und Gewinnübergabe
            </h2>
            <ol className="mt-2 list-decimal space-y-2 pl-5">
              <li>
                Vor der Ziehung am <strong>01.03.2027 um 18:00 Uhr</strong> wird die Liste aller
                gültigen Lose unveränderbar mit fortlaufenden, anonymisierten Losnummern von{' '}
                <strong>1 bis N</strong> geschlossen.
              </li>
              <li>
                Die Ermittlung der gewinnenden Losnummer erfolgt unter Wahrung gleicher Chancen für
                jedes Los per unabhängigem Zufallsgenerator — insbesondere live über{' '}
                <strong>random.org</strong> anhand der anonymisierten Zahlen 1 bis N (ohne
                Übermittlung personenbezogener Daten an random.org) oder mittels kryptographisch
                sicherem Zufallsgenerator — und wird nach Möglichkeit auf dem offiziellen
                Instagram-Kanal von Dumbos Pizza begleitet.
              </li>
              <li>
                Der Gewinner wird innerhalb von 48 Stunden nach der Ziehung über die bei der
                Bestellung angegebene Telefonnummer (telefonisch oder per Servicenachricht/SMS)
                benachrichtigt.
              </li>
              <li>
                <strong>Rückmeldefrist:</strong> Meldet sich der Gewinner nicht innerhalb von{' '}
                <strong>14 Kalendertagen</strong> ab dem ersten Benachrichtigungsversuch beim
                Veranstalter zurück oder kann der Gewinn aus Gründen, die in der Person des
                Gewinners liegen, nicht übergeben werden, verfällt der Gewinnanspruch ersatzlos und
                es wird per Zufallsgenerator unter den verbleibenden Losen ein Ersatzgewinner
                gezogen.
              </li>
              <li>
                <strong>Übergabe:</strong> Der Sachgewinn kann nach Terminvereinbarung im Restaurant
                ({SELLER.street}, {SELLER.postalCode} {SELLER.city}) persönlich abgeholt oder
                innerhalb des regulären Liefergebiets von Dumbos Pizza zugestellt werden.{' '}
                <strong>
                  Ein Postversand außerhalb des regulären Liefergebiets erfolgt nicht.
                </strong>{' '}
                Vor Übergabe ist die Volljährigkeit (amtlicher Lichtbildausweis, ab 18 Jahren) sowie
                die Berechtigung zur Gewinner-Telefonnummer nachzuweisen. Bei einem Gutscheinpaket
                (4 × 25,00 €) werden die Gutscheincodes digital bereitgestellt.
              </li>
            </ol>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              8. Trostpreis (10-%-Gutschein ab 3 Stickern)
            </h2>
            <p className="mt-2">
              Jeder Teilnehmer, der bis zum Abschlussstichtag mindestens{' '}
              <strong>3 bestätigte Sticker</strong> gesammelt hat und nicht den Hauptgewinn gewinnt,
              erhält als Trostpreis <strong>einen persönlichen Gutschein über 10 % Rabatt</strong>{' '}
              auf eine Bestellung ausschließlich über die Website <code>dumbospizza.de</code> (nicht
              gültig auf Lieferando; einlösbar vom{' '}
              <strong>02.03.2027 bis einschließlich 31.03.2027</strong>, einmalig ab dem
              regulären Mindestbestellwert, gebunden an die Teilnehmer-Telefonnummer, nicht mit
              anderen Rabattcodes kombinierbar, keine Barauszahlung). Der persönliche Gutscheincode
              ist ab dem 02.03.2027 im eigenen Kundenkonto („Mein Konto“) sowie nach Anmeldung auf{' '}
              <Link href="/aktion-ps5" className="text-primary-600 underline">
                dumbospizza.de/aktion-ps5
              </Link>{' '}
              abrufbar. Teilnehmern mit ausdrücklicher
              Einwilligung in den Erhalt von Werbe-SMS wird der Code zusätzlich per SMS zugesandt.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              9. Ausschluss bei Manipulation und Missbrauch
            </h2>
            <p className="mt-2">
              Der Veranstalter ist berechtigt, einzelne Personen von der Teilnahme auszuschließen
              oder Gewinne abzuerkennen, sofern berechtigte Gründe vorliegen, wie z. B. ein Verstoß
              gegen diese Teilnahmebedingungen, Altersunterschreitung, Schein- oder
              Spaßbestellungen, nachträglich unbegründete Zahlungsrückbuchungen oder technische
              Manipulationen.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              10. Änderung oder vorzeitige Beendigung
            </h2>
            <p className="mt-2">
              Der Veranstalter behält sich vor, das Gewinnspiel aus wichtigem, nicht vom
              Veranstalter zu vertretendem Grund (z. B. höhere Gewalt, schwerwiegende technische
              Störungen, behördliche Untersagung oder Manipulationsversuche, die eine
              ordnungsgemäße Durchführung unmöglich machen) anzupassen, zu unterbrechen oder
              vorzeitig zu beenden.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              11. Datenschutz (Informationen gemäß Art. 13 DSGVO)
            </h2>
            <ol className="mt-2 list-decimal space-y-2 pl-5">
              <li>
                <strong>Verantwortlicher:</strong> {SELLER.legalName}, {SELLER.street},{' '}
                {SELLER.postalCode} {SELLER.city}, E-Mail: {SELLER.email}.
              </li>
              <li>
                <strong>Verarbeitete Daten und Zwecke:</strong> Zur Durchführung des Gewinnspiels
                (Zuordnung von Stickern und Losen, Prüfung der Teilnahmeberechtigung, Ermittlung und
                Benachrichtigung des Gewinners, Bereitstellung von Gewinn- bzw. Trostpreis-Codes
                sowie Missbrauchsprävention) werden die normalisierte Telefonnummer, Vor-/Nachname
                aus der Bestellung, Bestellnummer, Bestellzeitpunkt, Bestellstatus und der
                anrechenbare Warenwert verarbeitet.
              </li>
              <li>
                <strong>Rechtsgrundlage:</strong> Rechtsgrundlage für die Durchführung des
                Gewinnspiels einschließlich der Gewinnerbenachrichtigung ist{' '}
                <strong>Art. 6 Abs. 1 S. 1 lit. b DSGVO</strong> (Erfüllung des
                Gewinnspielvertrags). Werbliche Status- oder Gutschein-SMS erfolgen ausschließlich
                bei gesondert erteilter Einwilligung auf Grundlage von{' '}
                <strong>Art. 6 Abs. 1 S. 1 lit. a DSGVO i. V. m. § 7 Abs. 2 UWG</strong> (jederzeit
                widerruflich unter{' '}
                <Link href="/sms-abmelden" className="text-primary-600 underline">
                  dumbospizza.de/sms-abmelden
                </Link>
                ). Eine Veröffentlichung des abgekürzten Vornamens des Gewinners (z. B. „Olena N.“)
                erfolgt nur nach gesonderter ausdrücklicher Einwilligung (Art. 6 Abs. 1 S. 1 lit. a
                DSGVO); ohne Einwilligung wird lediglich die gezogene Losnummer veröffentlicht.
              </li>
              <li>
                <strong>Empfänger:</strong> Bei Nutzung von <code>random.org</code> zur Ziehung
                werden ausschließlich anonyme Zahlen (1 bis N) und <strong>keine</strong>{' '}
                personenbezogenen Daten übermittelt. Sofern SMS versendet werden, erfolgt dies über
                unsere technischen Versanddienstleister (Auftragsverarbeiter gemäß Art. 28 DSGVO).
              </li>
              <li>
                <strong>Speicherdauer:</strong> Die gewinnspielspezifischen Sammel- und
                Ziehungsprotokolle werden spätestens 60 Tage nach Ablauf der Einlösefrist der
                Aktionsgutscheine bzw. vollständiger Gewinnabwicklung gelöscht, sofern keine
                gesetzlichen Aufbewahrungspflichten entgegenstehen (steuer- und handelsrechtliche
                Bestellbelege werden gemäß § 147 AO, § 257 HGB bis zu 10 Jahre aufbewahrt).
              </li>
              <li>
                <strong>Betroffenenrechte:</strong> Teilnehmer haben das Recht auf Auskunft (Art. 15
                DSGVO), Berichtigung (Art. 16 DSGVO), Löschung (Art. 17 DSGVO), Einschränkung der
                Verarbeitung (Art. 18 DSGVO), Datenübertragbarkeit (Art. 20 DSGVO), Widerruf
                erteilter Einwilligungen mit Wirkung für die Zukunft (Art. 7 Abs. 3 DSGVO) sowie
                Beschwerde bei einer Datenschutz-Aufsichtsbehörde (z. B. Bayerisches Landesamt für
                Datenschutzaufsicht – BayLDA). Ergänzend gilt unsere{' '}
                <Link href="/datenschutz" className="text-primary-600 underline">
                  Datenschutzerklärung
                </Link>
                .
              </li>
            </ol>
          </section>

          <section>
            <h2 className="text-lg font-bold text-gray-900">
              12. Schlussbestimmungen und Rechtsweg
            </h2>
            <p className="mt-2">
              Es gilt das Recht der Bundesrepublik Deutschland. Der Rechtsweg im Hinblick auf die
              Ziehung der Gewinner ist ausgeschlossen. Sollten einzelne Bestimmungen dieser
              Teilnahmebedingungen ganz oder teilweise unwirksam sein oder werden, bleibt die
              Gültigkeit der übrigen Teilnahmebedingungen hiervon unberührt.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
