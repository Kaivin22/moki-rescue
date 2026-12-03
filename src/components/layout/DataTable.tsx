import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
import { useResponsiveLayout } from './useResponsiveLayout';
export interface DataRow {
  key: string | number;
  cells: ReactNode[];
  mobile: ReactNode;
}
export function DataTable({
  columns,
  rows,
}: {
  columns: { title: string; flex?: number }[];
  rows: DataRow[];
}) {
  const { desktop } = useResponsiveLayout();
  if (!desktop)
    return (
      <View style={{ gap: 12 }}>
        {rows.map((row) => (
          <View key={row.key}>{row.mobile}</View>
        ))}
      </View>
    );
  return (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
      <View
        role="table"
        style={{
          minWidth: 840,
          flex: 1,
          backgroundColor: Colors.cardBg,
          borderWidth: 1,
          borderColor: Colors.border,
          borderRadius: 16,
          overflow: 'hidden',
        }}
      >
        <View role="row" style={{ flexDirection: 'row', backgroundColor: Colors.surface }}>
          {columns.map((column, i) => (
            <Text
              key={i}
              role="columnheader"
              style={{
                ...Typography.caption,
                fontWeight: '700',
                color: Colors.textSecondary,
                flex: column.flex ?? 1,
                padding: 14,
              }}
            >
              {column.title}
            </Text>
          ))}
        </View>
        {rows.map((row) => (
          <View
            key={row.key}
            role="row"
            style={{
              flexDirection: 'row',
              borderTopWidth: 1,
              borderTopColor: Colors.border,
              alignItems: 'center',
              minHeight: 64,
            }}
          >
            {row.cells.map((cell, i) => (
              <View key={i} role="cell" style={{ flex: columns[i]?.flex ?? 1, minWidth: 0, padding: 12 }}>
                {typeof cell === 'string' || typeof cell === 'number' ? (
                  <Text style={{ ...Typography.body, color: Colors.textPrimary }}>{cell}</Text>
                ) : (
                  cell
                )}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
