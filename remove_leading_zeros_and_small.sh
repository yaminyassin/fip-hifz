#!/bin/bash

# Script to remove leading zeros and "_small" string from filenames
# Usage: ./remove_leading_zeros_and_small.sh [directory_path]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_DIR="$SCRIPT_DIR/small"

TARGET_DIR="${1:-$DEFAULT_DIR}"

if [[ ! -d "$TARGET_DIR" ]]; then
    echo "Error: Directory '$TARGET_DIR' does not exist!"
    exit 1
fi

echo "Processing files in: $TARGET_DIR"
echo "----------------------------------------"

renamed_count=0

cd "$TARGET_DIR" || exit 1

for file in *_small.*; do
    [[ ! -f "$file" ]] && continue
    
    if [[ $file =~ ^([0-9]+)_small\.(.+)$ ]]; then
        number_part="${BASH_REMATCH[1]}"
        extension="${BASH_REMATCH[2]}"
        
        number_no_zeros=$((10#$number_part))
        
        new_filename="${number_no_zeros}.${extension}"
        
        if [[ -f "$new_filename" ]]; then
            echo "Warning: $new_filename already exists. Skipping $file"
            continue
        fi
        
        if mv "$file" "$new_filename"; then
            echo "Renamed: $file -> $new_filename"
            ((renamed_count++))
        else
            echo "Error: Failed to rename $file"
        fi
    else
        echo "Skipped: $file (doesn't match expected pattern)"
    fi
done

echo "----------------------------------------"
echo "Total files renamed: $renamed_count" 