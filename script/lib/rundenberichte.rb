# frozen_string_literal: true

# Checks the Rundenberichte in _includes/<smm|sgm>/<jahr>/sgN/*.md:
#   - each is included by its Mannschaft page <smm|sgm>/<jahr>/sgN/index.md;
#   - in each match (a "### Heim - Gast (a - b)" heading with a table of Bretter), the Bretter add up
#     to the result in the heading, and the table's head cell ("a-b", as 2½-3½ or 2.5-3.5) says the same.
#     A Brett's result is 1-0, 0-1, ½-½ or 0-0, optionally followed by a note ("1-0 FF"). Only the
#     first table below a heading holds the Bretter; a later one (in the Teamcaptain's text) is skipped.
#     Every Brett names both players; an absent one is written FF (a Forfait), never left empty.
#     Headings without a table (a spielfrei Runde) are skipped; Bretter above the first heading are a problem.
#   ruby script/lib/rundenberichte.rb   prints each problem and exits 1, or exits 0 (script/check runs it)
# test/rundenberichte_test.rb tests it.
module Rundenberichte
  module_function

  # "1½", "½", "2.5", "4" as a number; nil if it is none of these.
  def zahl(text)
    m = text.strip.match(/\A(\d*)(½|\.5)?\z/) or return nil
    return nil if m[1].empty? && m[2].nil?
    m[1].to_i + (m[2] ? 0.5 : 0)
  end

  # "a-b" or "a - b" as [a, b]; nil if unreadable.
  def paar(text)
    teile = text.split("-", -1)
    return nil unless teile.size == 2
    werte = teile.map { |t| zahl(t) }
    werte.all? ? werte : nil
  end

  def zeigen(paar)
    paar.map { |x| x == x.to_i ? x.to_i.to_s : x.to_s }.join("-")
  end

  BRETT = /\A\|\s*\d+\s*\|/
  ERLAUBT = [[1, 0], [0, 1], [0.5, 0.5], [0, 0]].freeze

  # The lines of the first Markdown table in text.
  def erste_tabelle(text)
    zeilen = text.lines
    start = zeilen.index { |l| l.start_with?("|") } or return []
    zeilen[start..].take_while { |l| l.start_with?("|") }
  end

  # Problems of one Rundenbericht's matches, each without the file name.
  def resultat_probleme(text)
    vorspann, *abschnitte = text.split(/^### /, -1)
    vorspann_probleme = if vorspann.lines.any? { |l| l.match?(BRETT) }
                          ["Brettresultate ohne Überschrift «### Heim - Gast (a - b)»"]
                        else
                          []
                        end
    vorspann_probleme + abschnitte.flat_map do |abschnitt|
      titel = abschnitt.lines.first.strip
      tabelle = erste_tabelle(abschnitt)
      zeilen = tabelle.select { |l| l.match?(BRETT) }
      next [] if zeilen.empty?

      m = titel.match(/\((\d+(?:\.5)?) - (\d+(?:\.5)?)\)\s*\z/)
      next ["«#{titel}»: kein Resultat «(a - b)» am Ende der Überschrift"] unless m
      resultat = [m[1].to_f, m[2].to_f]

      summe = [0.0, 0.0]
      fehler = []
      zeilen.each do |zeile|
        zellen = zeile.split("|").map(&:strip)
        if zellen[2].to_s.empty? || zellen[3].to_s.empty?
          fehler << "«#{titel}», Brett #{zellen[1]}: Spieler fehlt (bei einem Forfait «FF» eintragen)"
        end
        brett = paar(zellen[4].to_s.split.first.to_s)
        if brett.nil? || !ERLAUBT.include?(brett)
          fehler << "«#{titel}», Brett #{zellen[1]}: Resultat «#{zellen[4]}» unlesbar"
        else
          summe = [summe[0] + brett[0], summe[1] + brett[1]]
        end
      end
      next fehler if fehler.any?

      if summe != resultat
        fehler << "«#{titel}»: die Bretter ergeben #{zeigen(summe)}, nicht #{zeigen(resultat)}"
      end
      kopf = tabelle.find { |l| l.match?(/\A\|\s*Brett\s*\|/) }
      kopfzelle = kopf&.split("|")&.map(&:strip)&.[](4)
      if kopfzelle && paar(kopfzelle) != resultat
        fehler << "«#{titel}»: der Tabellenkopf sagt «#{kopfzelle}», nicht #{zeigen(resultat)}"
      end
      fehler
    end
  end

  # One line per problem, paths relative to root.
  def problems(root = ".")
    Dir.chdir(root) do
      Dir["_includes/{smm,sgm}/*/sg*/*.md"].sort.flat_map do |datei|
        seite = "#{File.dirname(datei).delete_prefix('_includes/')}/index.md"
        include_pfad = datei.delete_prefix("_includes/")
        probleme = resultat_probleme(File.read(datei)).map { |p| "#{datei}: #{p}" }
        eingebunden = /\{%-?\s*include\s+#{Regexp.escape(include_pfad)}\s*-?%\}/
        unless File.exist?(seite) && File.read(seite).match?(eingebunden)
          probleme.unshift("#{datei}: nicht eingebunden in #{seite}")
        end
        probleme
      end
    end
  end
end

if $PROGRAM_NAME == __FILE__
  bad = Rundenberichte.problems
  abort "#{bad.join("\n")}\nscript/check: correct these Rundenberichte (see the header of script/lib/rundenberichte.rb)" if bad.any?
end
