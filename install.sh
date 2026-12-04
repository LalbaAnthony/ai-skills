#!/bin/sh
set -eu

repo='LalbaAnthony/ai-skills'
mkt='ai-skills'

known=$(claude plugin marketplace list --json)
if printf '%s\n' "$known" | grep -q "\"name\": *\"$mkt\""; then
    claude plugin marketplace update "$mkt"
else
    claude plugin marketplace add "$repo"
fi

available=$(claude plugin list --json --available)
plugin_ids=$(printf '%s\n' "$available" \
    | grep -o "\"pluginId\": *\"[^\"]*@$mkt\"" \
    | sed 's/^"pluginId": *"\(.*\)"$/\1/')

for plugin_id in $plugin_ids; do
    claude plugin install "$plugin_id" --scope user
done
