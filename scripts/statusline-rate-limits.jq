# Paste this filter into the rate-limits jq invocation in ~/.claude/statusline.sh.
# $src is the last API reply time for this session (Unix seconds). --slurpfile old supplies the previous file.
select(.rate_limits)
| (now | floor) as $now
| ($old[0] // {}) as $previous
| select($src >= ($previous.source_at // 0))
| ($previous | with_entries(select((.value | type) == "object" and (.value.resets_at // 0) > $now))) as $active
| (.rate_limits | with_entries(select(.value != null)) | ((.five_hour, .seven_day) | objects) += {source_at: $src})
  as $incoming
| $active + $incoming + {updated: $now, source_at: $src}
